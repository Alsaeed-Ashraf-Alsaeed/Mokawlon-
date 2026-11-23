// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PROJECT_TYPES, sectionsFor } from "@/lib/generated/projectSchema";
import { askedServiceFromJson } from "@/lib/models/askedService";
import { EDIT_RESUBMITTED, EDIT_SAVED, REJECTED_EDIT, editSavedLine, rejectionText, requestDoneFace, requestSendLabel, resubmits } from "@/lib/models/requestRejectedEdit";
import { TYPE_STEP } from "@/lib/models/requestTypeStep";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

/**
 * The edit of a REFUSED project, as the app's request_form_rejected_edit_test.dart holds it (a27b4b633; pathwalk F14,
 * 22 Nov 2026; the owner: «fix it»): the form opens on the moderator's reason, at the top of its first step and on no later
 * one, and its send says «إعادة الإرسال للمراجعة», the property form's word, because that save sends the project back to the
 * moderators. Any other edit says «حفظ التعديلات»; a new project «أنشر طلبك» and shows no reason.
 */
const LIB = join(__dirname, "../../../../mobile-app/lib");
const DART = readFileSync(join(LIB, "ui/pages/request_form_page.dart"), "utf8");
const PROPERTY_FORM = readFileSync(join(LIB, "ui/pages/property_form_page.dart"), "utf8");

const REASON = "الصور المرفقة لا تخص موقع المشروع، أضف صور الحمامات نفسها";

describe("the words are the app's", () => {
  const block = DART.slice(DART.indexOf("abstract final class RequestFormRejectedEdit"));
  const word = (name: string) => new RegExp(`static const String ${name} =\\s*'([^']*)';`).exec(block)?.[1];

  it("the heading, the line under the reason, the line for no reason and the button, as the Dart's class writes them", () => {
    expect(REJECTED_EDIT.title).toBe(word("title"));
    expect(REJECTED_EDIT.next).toBe(word("next"));
    expect(REJECTED_EDIT.noReason).toBe(word("noReason"));
    expect(REJECTED_EDIT.resubmit).toBe(word("resubmit"));
    // Named, so a Dart that drifts with this file's constants (both read the same class) is still caught.
    expect(REJECTED_EDIT).toEqual({
      title: "سبب الرفض",
      next: "عدّل ما ذُكر، ثم اضغط «إعادة الإرسال للمراجعة» في الخطوة الأخيرة ليراجعه المشرف من جديد.",
      noReason: "رُفض هذا المشروع دون ذكر سبب.",
      resubmit: "إعادة الإرسال للمراجعة",
    });
    // The property form's word for the same act: a refused advert, resent.
    expect(PROPERTY_FORM).toContain(`'${REJECTED_EDIT.resubmit}'`);
  });

  it("a refusal is a status of `rejected` alone, the note is trimmed, and the last button follows both", () => {
    expect(DART).toContain("bool get _resubmits => widget.existing?.status == AskedServiceStatus.rejected;");
    expect(DART).toContain("_rejectionReason(widget.existing!.reviewNote.trim())");
    expect(DART).toContain("note.isEmpty ? RequestFormRejectedEdit.noReason : note,");
    expect(DART).toMatch(/_resubmits \? RequestFormRejectedEdit\.resubmit : \(_isEditing \? 'حفظ التعديلات' : 'أنشر طلبك'\)/);
  });
});

describe("what the page says once the edit is saved (full_asked_service_page.dart, eb0329de6)", () => {
  const PAGE = readFileSync(join(LIB, "ui/pages/full_asked_service_page.dart"), "utf8");

  it("«أُعيد إرسال طلبك للمراجعة» for a refused project's edit, the app's const word for word; every other edit keeps «تم تعديل الطلب»", () => {
    expect(EDIT_RESUBMITTED).toBe("أُعيد إرسال طلبك للمراجعة");
    expect(EDIT_SAVED).toBe("تم تعديل الطلب");
    expect(editSavedLine({ status: "rejected" } as never)).toBe(EDIT_RESUBMITTED);
    for (const status of ["open", "pending", "closed", "inProgress", "completed"]) expect(editSavedLine({ status } as never), status).toBe(EDIT_SAVED);
    expect(PAGE).toContain(`const String kEditResubmittedLine = '${EDIT_RESUBMITTED}';`);
    expect(PAGE).toContain("String editSavedLine(AskedServiceStatus before) =>\n    before == AskedServiceStatus.rejected ? kEditResubmittedLine : 'تم تعديل الطلب';");
    // Chosen before the form opens, so a read of the page that lands first does not change it; shown when the save is in.
    expect(PAGE).toMatch(/final String said = editSavedLine\(widget\.askedService\.status\);\n\s+final bool saved = await showAskServiceSheet\(/);
    expect(PAGE).toContain("showDoneToast(said, context);");
    // «مشاريعي»'s «تعديل» says it too (89b2bd629): the project's state as the form opens, shown only once the form has saved.
    const list = readFileSync(join(LIB, "ui/pages/my_requests_page.dart"), "utf8");
    expect(list).toContain("final String said = editSavedLine(whole.status);");
    expect(list).toContain("final bool? saved = await Navigator.of(context).push<bool>(");
    expect(list).toContain("if (saved == true && mounted) showDoneToast(said, context);");
  });

  it("the form says it in a toast after an edit's save — chosen before the save is sent, said once the save is in, never when it was refused (the one edit page is «مشاريعي»'s and the project page's)", () => {
    const form = readFileSync(join(__dirname, "..", "..", "components/me/RequestForm.tsx"), "utf8");
    expect(form).toMatch(/const saidAfter = editSavedLine\(existing\);\n\s+setBusy\(true\);/);
    expect(form).toMatch(/if \(!existing\) toast\(SENT_TOAST\.request\);\n\s+else toast\(saidAfter\);\n\s+router\.push\(engine\.landing\);/);
    expect(form.match(/toast\(/g)).toHaveLength(2);
    // The toast follows the refusal's `return`: the save landed before it is said.
    expect(form.indexOf("else toast(saidAfter);")).toBeGreaterThan(form.indexOf("if (!done.ok) {"));
    expect(form).toContain("doneLabel={requestDoneFace(existing)}");
  });

  it("the send button's ✓: «تم الإرسال» for a new project, «تم الحفظ» for an edit saved in place, the app's line for a refused project's", () => {
    expect(requestDoneFace(null)).toBe("تم الإرسال");
    expect(requestDoneFace(undefined)).toBe("تم الإرسال");
    expect(requestDoneFace({ status: "rejected" } as never)).toBe(EDIT_RESUBMITTED);
    for (const status of ["open", "pending", "closed", "inProgress"]) expect(requestDoneFace({ status } as never), status).toBe("تم الحفظ");
  });
});

describe("the rule", () => {
  const model = (status: string) => ({ status }) as never;

  it("only a refused project's edit resubmits", () => {
    expect(resubmits(model("rejected"))).toBe(true);
    for (const status of ["open", "pending", "inProgress", "completed", "closed"]) expect(resubmits(model(status)), status).toBe(false);
    expect(resubmits(undefined)).toBe(false);
    expect(resubmits(null)).toBe(false);
  });

  it("the box says the moderator's note trimmed, or the line for none", () => {
    expect(rejectionText(`  ${REASON}  `)).toBe(REASON);
    expect(rejectionText("")).toBe(REJECTED_EDIT.noReason);
    expect(rejectionText("   \n ")).toBe(REJECTED_EDIT.noReason);
    // Inner breaks are the moderator's own.
    expect(rejectionText("أولاً\nثانياً")).toBe("أولاً\nثانياً");
  });

  it("the last button: «إعادة الإرسال للمراجعة» on a refused edit, «حفظ التعديلات» on any other, «أنشر طلبك» on a new project", () => {
    expect(requestSendLabel(model("rejected"))).toBe("إعادة الإرسال للمراجعة");
    for (const status of ["open", "pending", "closed"]) expect(requestSendLabel(model(status)), status).toBe("حفظ التعديلات");
    expect(requestSendLabel(undefined)).toBe("أنشر طلبك");
  });
});

/** The form on an edit of a bathroom project in [status], with [note] on record, or a new project when [status] is null. */
async function drawn(status: string | null, note = ""): Promise<string> {
  const { RequestForm } = await import("@/components/me/RequestForm");
  const spec = PROJECT_TYPES.bathroom;
  const existing = status === null ? undefined : askedServiceFromJson(
    {
      projectType: "bathroom", contractScope: "supplyAndInstall", location: "الرياض", services: spec.trades.slice(0, 1), status, reviewNote: note,
      serviceDetails: "تجديد حمامين في شقة مسكونة بحي الملقا",
      specs: { bathroomCount: 2, propertyKind: "شقة", propertyStatus: "مسكون حالياً", accessRoad: "شارع فرعي", startWindow: "خلال أسبوع" },
    },
    { id: "2026-11-23 10:00:00", customerPhone: "+9665XXXXXXXX" },
  );
  return renderToStaticMarkup(createElement(RequestForm, { phone: "+9665XXXXXXXX", owner: null, existing }));
}

const BOX = "data-rejection-reason";
/** The box's own markup: it holds paragraphs only, so its first closing div ends it. */
const box = (html: string): string => {
  const at = html.indexOf(BOX);
  return at < 0 ? "" : html.slice(at, html.indexOf("</div>", at));
};
/** The send button's resting label, the first face of its grid (the sr-only echo and the reason's line quote it too). */
const sendFace = (html: string, label: string): boolean =>
  html.includes('<span aria-hidden="true" class="grid"><span class="') &&
  new RegExp(`<span aria-hidden="true" class="grid"><span class="[^"]*">${label}</span>`).test(html);

describe("the form, drawn", () => {
  it("A REFUSED PROJECT'S EDIT opens on the moderator's reason, at the top of the first step, and sends it back with «إعادة الإرسال للمراجعة»", async () => {
    const html = await drawn("rejected", `  ${REASON}  `);
    expect(html.split(BOX)).toHaveLength(2);
    const inBox = box(html);
    expect(inBox).toContain(`>${REJECTED_EDIT.title}<`);
    expect(inBox, "the reason, word for word, trimmed").toContain(`data-rejection-note="" class="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-ink">${REASON}</p>`);
    expect(inBox).toContain(`>${REJECTED_EDIT.next}<`);
    // At the top: inside the first step, above its heading, its first question and every later step's title.
    expect(html.slice(0, html.indexOf(BOX)).match(/<section/g)).toHaveLength(1);
    expect(html.indexOf(BOX)).toBeLessThan(html.indexOf(">نوع المشروع<"));
    expect(html.indexOf(BOX)).toBeLessThan(html.indexOf(TYPE_STEP.question));
    expect(html.indexOf(BOX)).toBeLessThan(html.indexOf(`>${sectionsFor(PROJECT_TYPES.bathroom, "supplyAndInstall")[0].title}<`));
    // The last step's button.
    expect(sendFace(html, REJECTED_EDIT.resubmit)).toBe(true);
    expect(sendFace(html, "حفظ التعديلات")).toBe(false);
    // The save sends it to the moderators, so the ✓ says what became of it in the app's words (kEditResubmittedLine), not the
    // site's «تم الإرسال» of a new project and not the «تم الحفظ» of an edit saved in place.
    expect(html).toContain(EDIT_RESUBMITTED);
    expect(html).not.toContain("تم الإرسال");
    expect(html).not.toContain("تم الحفظ");
  });

  it("a refused project with no reason on record says so, rather than show an empty box", async () => {
    for (const note of ["", "   "]) {
      const html = await drawn("rejected", note);
      expect(box(html), JSON.stringify(note)).toContain(`>${REJECTED_EDIT.noReason}<`);
      expect(sendFace(html, REJECTED_EDIT.resubmit)).toBe(true);
    }
  });

  it("the moderator's note is text: a tag in it is shown, never drawn, and its line breaks stay", async () => {
    const html = await drawn("rejected", "ارفق <b>الصور</b> & المخطط\nثم أعد الإرسال");
    expect(box(html)).toContain("ارفق &lt;b&gt;الصور&lt;/b&gt; &amp; المخطط\nثم أعد الإرسال");
    expect(box(html)).not.toContain("<b>");
  });

  for (const status of ["open", "pending", "closed"]) {
    it(`an edit of a ${status} project saves in place: no reason, and «حفظ التعديلات»`, async () => {
      // A note left on a project the moderators later approved is not a refusal any more.
      const html = await drawn(status, REASON);
      expect(html).not.toContain(BOX);
      expect(html).not.toContain(REASON);
      expect(html).not.toContain(REJECTED_EDIT.title);
      expect(sendFace(html, "حفظ التعديلات")).toBe(true);
      expect(sendFace(html, REJECTED_EDIT.resubmit)).toBe(false);
      expect(html).toContain("تم الحفظ");
    });
  }

  it("a new project still says «أنشر طلبك», and shows no reason", async () => {
    const html = await drawn(null);
    expect(html).not.toContain(BOX);
    expect(html).not.toContain(REJECTED_EDIT.title);
    expect(sendFace(html, "أنشر طلبك")).toBe(true);
    expect(sendFace(html, REJECTED_EDIT.resubmit)).toBe(false);
    expect(html).toContain("تم الإرسال");
  });
});
