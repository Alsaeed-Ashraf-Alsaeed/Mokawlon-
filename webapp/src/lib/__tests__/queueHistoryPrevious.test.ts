// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The moderators' HISTORY rows of the projects queue draw NO previous-refusal line, as the app's history card does not (the lead's round 2,
// point 2: «draw the previous-refusal line as the app's history card does»). The app's line, «أُعيد إرساله بعد رفض سابق: …», is on the WAITING
// row alone (request_queue_api_page.dart `_row`, which projectQueuePrevious.test.ts holds the queue card to); its history tabs are
// `QueueHistoryList`, whose footer (queue_history.dart) says: the person, the badge, «سبب الرفض:» on a rejected row, and «عرض» and «إخفاء» on a
// published one — «a rejected row shows its reason and nothing else». D20's `previous` reaches the history items (the API's tabs carry it) and
// the app's parse keeps it, but nothing in the history footer reads it. The site's rows are the same: this holds both to that.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { HISTORY_COPY, advertSheet, historyRow } from "@/lib/models/queueHistory";
import { RESENT_AFTER_REFUSAL } from "@/lib/models/projectQueueApi";
import { NAMES, queuedRequest } from "./queueRows";

const ROOT = join(__dirname, "..", "..", "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const HISTORY = read("mobile-app/lib/ui/widgets/moderation/queue_history.dart");
const PAGE = read("mobile-app/lib/ui/pages/request_queue_api_page.dart");

describe("the app's history card", () => {
  it("draws the person, the badge, the reason of a rejected row and the two buttons of a published one — and never a previous-refusal line", () => {
    expect(HISTORY).toContain("// history: a rejected row shows its reason and nothing else; a published row can be opened, or");
    expect(HISTORY).toContain("if (widget.isRejected(item) && note.isNotEmpty) ...<Widget>[");
    expect(HISTORY).toContain("Text('${kQueueHistoryCopy['reason']} $note',");
    expect(HISTORY).toContain("if (widget.isPublished(item)) ...<Widget>[");
    expect(HISTORY).not.toContain("previousRefusal");
    expect(HISTORY).not.toContain("kResentAfterRefusalLine");
    // The projects' history tab hands it the reason and the badge, not the previous refusal.
    const history = PAGE.slice(PAGE.indexOf("Widget _history() => QueueHistoryList<AskedService>("), PAGE.indexOf("@override\n  Widget build(BuildContext context)"));
    expect(history).toContain("noteOf: (AskedService r) => r.reviewNote,");
    expect(history).toContain("badgeOf: (AskedService r) => r.status.label,");
    expect(history).not.toContain("previousRefusal");
    // The one place the line is drawn is the waiting row.
    const waiting = PAGE.slice(PAGE.indexOf("Widget _row(AskedService project) {"));
    expect(waiting).toContain("kResentAfterRefusalLine");
    expect(waiting).toContain("project.previousRefusal != null");
  });
});

describe("the site's history rows", () => {
  it("say the reason of a rejected row, in the app's words, and no previous line — for a replacement's row too", () => {
    expect(HISTORY).toContain(`'reason': '${HISTORY_COPY.reason}',`);
    expect(HISTORY_COPY.reason).toBe("سبب الرفض:");
    // A replacement's own row (D20 carries `previous` on it): no line, and a rejected one's reason is its own note, trimmed.
    const replacement = queuedRequest({ status: "rejected", reviewNote: "  صور غير واضحة ", details: "ترميم حمام", previous: { reviewNote: "الصور لا تخص الموقع", reviewedAt: null } });
    const row = historyRow("request", replacement, NAMES);
    expect(row.reason).toBe("صور غير واضحة");
    expect(JSON.stringify(row)).not.toContain(RESENT_AFTER_REFUSAL);
    expect(JSON.stringify(row)).not.toContain("الصور لا تخص الموقع");
    // The advert a tap opens says none either: the app's page for a project, like its history footer, has no such line.
    expect(JSON.stringify(advertSheet("request", replacement, NAMES))).not.toContain("الصور لا تخص الموقع");
    // The row is the tile and its footer's facts: the tile, the person line, the badge, the reason, the hide.
    expect(Object.keys(row).sort()).toEqual(["badge", "hide", "id", "person", "reason", "status", "tile", "title"]);
    const live = historyRow("request", queuedRequest({ status: "open", reviewNote: "", details: "ترميم", previous: { reviewNote: "", reviewedAt: null } }), NAMES);
    expect(live.reason).toBe("");
    expect(live.hide).toBe(true);
  });

  it("and the component that draws them reads no `previous`", () => {
    for (const file of ["QueueHistory.tsx", "QueueAdvertView.tsx"]) {
      const src = read(`webapp/src/components/admin/${file}`);
      expect(src, file).not.toContain("previous");
      expect(src, file).not.toContain(RESENT_AFTER_REFUSAL);
    }
    expect(read("webapp/src/lib/models/queueHistory.ts")).not.toContain("previous");
  });
});
