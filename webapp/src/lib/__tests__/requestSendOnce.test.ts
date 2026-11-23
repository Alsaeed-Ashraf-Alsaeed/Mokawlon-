// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What the post form says BEFORE the send since 0511 (the owner, 23 Nov 2026, first-hand: «a user can't edit a project unless a
// moderator took it down»): nobody edits a project once it is sent, so the form says it («بعد الإرسال لا يُعدَّل المشروع إلا إذا رفضه
// المشرف», the app's `kSendOnceNote`, key request-send-once-note), and the photographs — which the «أضف صور الموقع» card on a posted
// project used to ask for — are asked for in the form's own photographs step, with the card's reason. Held to request_form_page.dart,
// which this file read at the app's head.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PROJECT_TYPES } from "@/lib/generated/projectSchema";
import { MAX_REQUEST_IMAGES, askedServiceFromJson } from "@/lib/models/askedService";
import { SEND_ONCE_NOTE } from "@/lib/models/requestRejectedEdit";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const ROOT = join(__dirname, "..", "..", "..", "..");
const DART = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/request_form_page.dart"), "utf8");
const FORM = readFileSync(join(ROOT, "webapp/src/components/me/RequestForm.tsx"), "utf8");

/** The words the Dart's photographs label says after the cap, read from its line rather than typed here. */
const DART_HINT = /_label\('صور الموقع',\n\s+'اختياري وحتى \$kMaxRequestImages — ([^']*)'\),/.exec(DART)?.[1] ?? "";

describe("the photographs' hint moved into the form (the app's label under «صور الموقع»)", () => {
  it("«أضف صور الموقع الآن: المقاول الذي يرى الموقع يعطيك سعرًا، والذي لا يراه يكتب «السعر بعد المعاينة»», the Dart's words and nothing after them", async () => {
    const { PHOTOS_NOW_HINT } = await import("@/components/me/RequestForm");
    expect(DART_HINT.length, "the Dart's label was read").toBeGreaterThan(40);
    expect(PHOTOS_NOW_HINT).toBe(DART_HINT);
    expect(PHOTOS_NOW_HINT).toBe("أضف صور الموقع الآن: المقاول الذي يرى الموقع يعطيك سعرًا، والذي لا يراه يكتب «السعر بعد المعاينة»");
    // The cap in front of it is the Dart's `kMaxRequestImages`, which is the site's.
    expect(DART).toContain("'اختياري وحتى $kMaxRequestImages — أضف صور الموقع الآن:");
    expect(MAX_REQUEST_IMAGES).toBe(6);
    // The form's hint is the cap, a dash, and that sentence: not the old «صورة واحدة توفّر زيارة معاينة».
    expect(FORM).toContain("hint={`اختياري وحتى ${MAX_REQUEST_IMAGES} — ${PHOTOS_NOW_HINT}`}");
    expect(FORM).not.toContain("صورة واحدة توفّر زيارة معاينة");
    expect(DART).not.toContain("صورة واحدة توفّر زيارة معاينة");
  });

  it("drawn on the photographs' step of the form, once, beside «صور الموقع»", async () => {
    const { RequestForm } = await import("@/components/me/RequestForm");
    const spec = PROJECT_TYPES.bathroom;
    const existing = askedServiceFromJson(
      {
        projectType: "bathroom", contractScope: "supplyAndInstall", location: "الرياض", services: spec.trades.slice(0, 1), status: "rejected",
        serviceDetails: "تجديد حمامين في شقة مسكونة بحي الملقا", specs: {},
      },
      { id: "2026-11-23 10:00:00", customerPhone: "+9665XXXXXXXX" },
    );
    const html = renderToStaticMarkup(createElement(RequestForm, { phone: "+9665XXXXXXXX", owner: null, existing }));
    const hint = `اختياري وحتى ${MAX_REQUEST_IMAGES} — ${DART_HINT}`;
    expect(html.split(hint)).toHaveLength(2);
    expect(html.indexOf(">صور الموقع<")).toBeGreaterThan(0);
    expect(html.indexOf(">صور الموقع<")).toBeLessThan(html.indexOf(hint));
  });
});

describe("«بعد الإرسال لا يُعدَّل المشروع إلا إذا رفضه المشرف» before the send", () => {
  it("is the Dart's const word for word, and the project form draws it once, above the send button, on a new project", async () => {
    expect(DART).toContain(`const String kSendOnceNote = '${SEND_ONCE_NOTE}';`);
    expect(SEND_ONCE_NOTE).toBe("بعد الإرسال لا يُعدَّل المشروع إلا إذا رفضه المشرف");
    const { RequestForm } = await import("@/components/me/RequestForm");
    const html = renderToStaticMarkup(createElement(RequestForm, { phone: "+9665XXXXXXXX", owner: null }));
    expect(html.split(`>${SEND_ONCE_NOTE}</p>`)).toHaveLength(2);
    expect(html.indexOf(SEND_ONCE_NOTE)).toBeLessThan(html.indexOf('<span aria-hidden="true" class="grid">'));
    // The app draws it on the LAST step only (`if (last)`), over the row that holds the send; the site's steps are one page, so it
    // stands over its one send.
    expect(DART).toMatch(/if \(last\) \.\.\.<Widget>\[\n\s+Text\(\n\s+_resubmits \? '\$\{RequestFormRejectedEdit\.makesNew\} \$kSendOnceNote' : kSendOnceNote,/);
  });
});
