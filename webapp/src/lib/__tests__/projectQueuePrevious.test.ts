// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The moderators' queue card of a project that REPLACES a refused or taken-down one (0511, M9; the app's request_queue_api_page.dart
// `kResentAfterRefusalLine`): «أُعيد إرساله بعد رفض سابق: <what that refusal said>», and just «أُعيد إرساله بعد رفض سابق» when it said nothing; a
// project refused in place keeps «سبب الرفض السابق: <note>». D20's item carries `previous` (null | { reviewNote, reviewedAt }); the old project is
// deleted and in no tab. Held to the app's card and its parse, which this file read at the app's head.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RESENT_AFTER_REFUSAL, previousLine, projectRow, type ProjectRowApi } from "@/lib/models/projectQueueApi";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh: () => {}, push: () => {} }) }));

const ROOT = join(__dirname, "..", "..", "..", "..");
const DART = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/request_queue_api_page.dart"), "utf8");
const PARSE = readFileSync(join(ROOT, "mobile-app/lib/data/api/request_queue_api.dart"), "utf8");
const CORE = readFileSync(join(ROOT, "backend/core/src/request-admin.ts"), "utf8");

const BASE = {
  id: "01890a5d-ac96-774b-bcce-b302099d0021", details: "ترميم مطبخ كامل", reviewNote: "", budgetMin: 0, budgetMax: 0, isUrgent: false,
  sitePhotos: [], inspirationPhotos: [], customerName: "أبو فهد", postedAt: "2026-10-26T22:30:00.000Z",
};

describe("the line, as the app words it", () => {
  it("is the Dart's const, and the card's expression: the replacement's line first, the in-place refusal's after", () => {
    expect(DART).toContain(`const String kResentAfterRefusalLine = '${RESENT_AFTER_REFUSAL}';`);
    expect(RESENT_AFTER_REFUSAL).toBe("أُعيد إرساله بعد رفض سابق");
    expect(DART).toContain("if (project.previousRefusal != null || project.reviewNote.trim().isNotEmpty)");
    expect(DART).toMatch(
      /project\.previousRefusal != null\n\s+\? \(project\.previousRefusal!\.trim\(\)\.isEmpty\n\s+\? kResentAfterRefusalLine\n\s+: '\$kResentAfterRefusalLine: \$\{project\.previousRefusal!\.trim\(\)\}'\)\n\s+: 'سبب الرفض السابق: \$\{project\.reviewNote\}',/,
    );
    // Its parse: `previous` is a map → its reviewNote ('' when it has none); anything else → null.
    expect(PARSE).toContain("..['previousRefusal'] = a['previous'] is Map ? '${(a['previous'] as Map)['reviewNote'] ?? ''}' : null");
    // D20's own shape (core): non-null on a project that replaces one, with the refusal's note and when.
    expect(CORE).toContain("previous: { reviewNote: string; reviewedAt: string | null } | null;");
  });

  it("a replacement says it answers a refusal, with what the refusal said, trimmed; with nothing said, the line alone", () => {
    expect(previousLine({ reviewNote: "  الصور لا تخص الموقع  " }, "")).toBe("أُعيد إرساله بعد رفض سابق: الصور لا تخص الموقع");
    for (const said of ["", "   ", "\n"]) expect(previousLine({ reviewNote: said }, ""), JSON.stringify(said)).toBe("أُعيد إرساله بعد رفض سابق");
    // The replacement wins over a note left on the row itself: it is not a project refused in place.
    expect(previousLine({ reviewNote: "الصور" }, "ملاحظة قديمة")).toBe("أُعيد إرساله بعد رفض سابق: الصور");
    expect(previousLine({ reviewNote: "" }, "ملاحظة قديمة")).toBe("أُعيد إرساله بعد رفض سابق");
  });

  it("a project refused in place keeps «سبب الرفض السابق: …» while it has a note, and none without one", () => {
    expect(previousLine(null, "  أضف صوراً للموقع ")).toBe("سبب الرفض السابق: أضف صوراً للموقع");
    expect(previousLine(undefined, "أضف صوراً")).toBe("سبب الرفض السابق: أضف صوراً");
    expect(previousLine(null, "")).toBeNull();
    expect(previousLine(null, "   ")).toBeNull();
  });
});

describe("the row and the card", () => {
  const row = (over: Parameters<typeof projectRow>[0]) => projectRow(over, { place: "الرياض", services: ["سباكة"] });

  it("the row carries the finished line of a replacement; the refusal's reviewedAt and the keys stay on the server", () => {
    const made = row({ ...BASE, previous: { reviewNote: "صور غير واضحة" } });
    expect(made.previousLine).toBe("أُعيد إرساله بعد رفض سابق: صور غير واضحة");
    expect(JSON.stringify(made)).not.toContain("reviewedAt");
    expect(row({ ...BASE, previous: null }).previousLine).toBeNull();
  });

  const card = (r: ProjectRowApi[]) => import("@/components/admin/ProjectQueueApi").then((m) => renderToStaticMarkup(createElement(m.ProjectQueueApi, { initial: r })));

  it("drawn: one line per card, the replacement's own, never both lines", async () => {
    const html = await card([
      row({ ...BASE, id: "r1", previous: { reviewNote: "الصور لا تخص الموقع" }, reviewNote: "ملاحظة على الصف نفسه" }),
      row({ ...BASE, id: "r2", previous: { reviewNote: "" } }),
      row({ ...BASE, id: "r3", previous: null, reviewNote: "أضف صوراً" }),
      row({ ...BASE, id: "r4", previous: null }),
    ]);
    expect(html).toContain("<p>أُعيد إرساله بعد رفض سابق: الصور لا تخص الموقع</p>");
    expect(html).toContain("<p>أُعيد إرساله بعد رفض سابق</p>");
    expect(html).toContain("<p>سبب الرفض السابق: أضف صوراً</p>");
    expect(html.split("أُعيد إرساله بعد رفض سابق").length - 1).toBe(2);
    expect(html.split("سبب الرفض السابق").length - 1).toBe(1);
    // The note on the replacement's own row is not drawn as an in-place refusal's.
    expect(html).not.toContain("ملاحظة على الصف نفسه");
  });
});
