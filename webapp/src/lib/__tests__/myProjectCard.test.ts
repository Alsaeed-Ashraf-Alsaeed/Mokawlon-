// منصة مقاولون — «مشاريعي» as the app draws it since 16 Nov 2026: design D (cab3fd12), the floating «أضف مشروع»
// (28a31f79), the close question of 17 Nov, the page's filters and search. Every word read against the Dart.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ADD_PROJECT, CLOSED_SAID, DELETED_SAID, DELETE_CONFIRM, DELETE_TITLE, MY_PROJECTS_EMPTY, MY_PROJECTS_FILTERS,
  MY_PROJECTS_TITLE, MY_PROJECT_NO_BUDGET, NO_SEARCH_RESULTS, REOPENED_SAID, SEARCH_CLEAR, SEARCH_HINT, deleteWarning,
  EDIT_AND_RESEND, filterMatches, ownerMayToggleOpen, projectMatchesQuery, projectNotices, projectSearchText,
} from "@/lib/models/myProject";

const REPO = join(__dirname, "..", "..", "..", "..");
const read = (p: string) => readFileSync(join(REPO, p), "utf8");
const card = read("mobile-app/lib/ui/widgets/my_project_card.dart");
const page = read("mobile-app/lib/ui/pages/my_requests_page.dart");
const status = read("mobile-app/lib/ui/widgets/asked_service_status.dart");
const profile = read("mobile-app/lib/ui/pages/profile_page.dart");
const web = (p: string) => read(`webapp/src/${p}`);

describe("design D's words are the app's", () => {
  it("the title, the no-budget line, the notices and the edit label", () => {
    expect(page).toContain(`title: widget.onlyMine ? '${MY_PROJECTS_TITLE}' : 'المشاريع المعروضة',`);
    expect(card).toContain(`const String kMyProjectNoBudget = '${MY_PROJECT_NO_BUDGET}';`);
    expect(page).toContain("'تم رفض المشروع. عدّله وأعد إرساله.'");
    expect(page).toContain("'سبب الرفض: $note — عدّل مشروعك وأعد إرساله.'");
    expect(page).toContain("'مشروعك قيد المراجعة — يظهر للمقاولين بعد اعتماده، خلال 24 ساعة.'");
    expect(page).toContain("'${offersCountLabel(s.applicationsCount)} بانتظار قرارك'");
    // ONE label for the one edit there is (0511; the owner, 23 Nov 2026: «a user can't edit a project unless a moderator took it
    // down»): the edit makes a NEW project and deletes the old one, so it says «عدّل وأعد الإرسال» (`kEditAndResendLabel`), drawn
    // for a refused or taken-down project alone. The card's other texts, «عدّله وأعد إرساله», are true under this rule and stay.
    expect(status).toContain(`const String kEditAndResendLabel = '${EDIT_AND_RESEND}';`);
    expect(page).toMatch(/label: Text\(\n\s+kEditAndResendLabel,/);
    expect(page).not.toContain("'تعديل وإعادة الإرسال'");
    expect(page).not.toContain("'تعديل',");
    expect(EDIT_AND_RESEND).toBe("عدّل وأعد الإرسال");
  });

  it("the notices by state: the review, a refusal with and without its reason, the offers waiting while open, else none", () => {
    const p = (status: string, over: Partial<{ reviewNote: string; isOpen: boolean; applicationsCount: number }> = {}) =>
      projectNotices({ status, reviewNote: "", isOpen: status === "open", applicationsCount: 0, ...over });
    expect(p("pending")).toEqual([{ kind: "review", text: "مشروعك قيد المراجعة — يظهر للمقاولين بعد اعتماده، خلال 24 ساعة." }]);
    expect(p("rejected")).toEqual([{ kind: "rejected", text: "تم رفض المشروع. عدّله وأعد إرساله." }]);
    expect(p("rejected", { reviewNote: " صور غير واضحة " })[0].text).toBe("سبب الرفض: صور غير واضحة — عدّل مشروعك وأعد إرساله.");
    expect(p("open", { applicationsCount: 4 })).toEqual([{ kind: "offers", text: "4 عروض بانتظار قرارك" }]);
    expect(p("open", { applicationsCount: 2 })[0].text).toBe("عرضان بانتظار قرارك");
    expect(p("open")).toEqual([]);
    expect(p("closed", { applicationsCount: 3 })).toEqual([]);
    expect(p("inProgress", { applicationsCount: 3 })).toEqual([]);
  });

  it("the menu closes and reopens only where ownerMayToggleOpen says, and deletes everywhere", () => {
    expect(status).toContain("!(s.isInProgress || s.isCompleted || s.isCancelled || s.status.awaitingReview);");
    expect(page).toContain("child: Text(askedService.isOpen ? 'إغلاق المشروع' : 'إعادة فتح المشروع',");
    expect(page).toContain("child: Text('حذف',");
    expect(page).toContain("tooltip: 'إجراءات',");
    for (const s of ["open", "closed"]) expect(ownerMayToggleOpen(s, false), s).toBe(true);
    for (const s of ["inProgress", "completed", "pending", "rejected"]) expect(ownerMayToggleOpen(s, false), s).toBe(false);
    expect(ownerMayToggleOpen("closed", true)).toBe(false);
    const actions = web("components/me/MyRequestActions.tsx");
    expect(actions).toContain('{closed ? "إعادة فتح المشروع" : "إغلاق المشروع"}');
    expect(actions).toContain("const toggles = ownerMayToggleOpen(status, cancelled) && !locked;");
  });

  it("the delete dialog and the toasts", () => {
    expect(page).toContain(`title: '${DELETE_TITLE}',`);
    expect(page).toContain("'على هذا المشروع ${offersCountLabel(offers)}. سيتم حذفه نهائياً ولا يمكن التراجع.'");
    expect(page).toContain("'سيتم حذف المشروع نهائياً ولا يمكن التراجع.'");
    expect(page).toContain(`confirmText: '${DELETE_CONFIRM}',`);
    expect(page).toContain(`showDoneToast('${DELETED_SAID}', context);`);
    expect(deleteWarning(0)).toBe("سيتم حذف المشروع نهائياً ولا يمكن التراجع.");
    expect(deleteWarning(1)).toBe("على هذا المشروع عرض واحد. سيتم حذفه نهائياً ولا يمكن التراجع.");
    expect(deleteWarning(11)).toBe("على هذا المشروع 11 عرضًا. سيتم حذفه نهائياً ولا يمكن التراجع.");
    expect(status).toContain(`'${CLOSED_SAID}' : '${REOPENED_SAID}'`);
  });
});

describe("the page's filters and search are the app's", () => {
  it("«المفتوحة», «المغلقة», «الكل», «الكل» first chosen, as the customer's own list's default", () => {
    for (const f of MY_PROJECTS_FILTERS) expect(page).toContain(`'${f.label}'`);
    expect(page).toContain("if (widget.onlyMine) AskedServiceFilter.all: 'الكل',");
    expect(read("mobile-app/lib/logic/users_cubit/user_cubit.dart")).toContain("AskedServiceFilter myAskedServicesFilter = AskedServiceFilter.all;");
    expect(web("components/me/MyProjectsFilter.tsx")).toContain('useState<Filter>("all")');
    expect([true, false].map((o) => filterMatches("all", o))).toEqual([true, true]);
    expect([true, false].map((o) => filterMatches("open", o))).toEqual([true, false]);
    expect([true, false].map((o) => filterMatches("closed", o))).toEqual([false, true]);
  });

  it("the search box's words, and what a project is searched by: its brief, its city, its trades, folded", () => {
    expect(page).toContain(`hintText: '${SEARCH_HINT}',`);
    expect(page).toContain(`tooltip: '${SEARCH_CLEAR}',`);
    expect(page).toContain(`? '${NO_SEARCH_RESULTS}'`);
    const text = projectSearchText({ serviceDetails: "ترميم دورة مياه", location: "الرياض", services: ["سبّاك", "كهربائي"] });
    expect(projectMatchesQuery(text, "دورة")).toBe(true);
    expect(projectMatchesQuery(text, "الرياض")).toBe(true);
    expect(projectMatchesQuery(text, "سباك")).toBe(true);
    expect(projectMatchesQuery(text, "  ")).toBe(true);
    expect(projectMatchesQuery(text, "جدة")).toBe(false);
    // One field's end and the next one's start are not one word.
    expect(projectMatchesQuery(text, "مياهالرياض")).toBe(false);
  });

  it("the empty list's words, and no second way to a new project in it", () => {
    expect(page).toContain(`? '${MY_PROJECTS_EMPTY.title}'`);
    expect(page).toContain(`? '${MY_PROJECTS_EMPTY.message}'`);
    const site = web("app/me/requests/page.tsx");
    expect(site).not.toContain('href="/me/requests/new"');
    expect(site).toContain("<AddProjectFab />");
  });
});

describe("«أضف مشروع» floats over «مشاريعي»", () => {
  it("the app's floating button, its words and its form", () => {
    expect(profile).toContain("key: const ValueKey<String>('myProjectsAdd'),");
    expect(profile).toMatch(new RegExp(`label: Text\\(\\s+'${ADD_PROJECT}',`));
    expect(profile).toContain("onPressed: _openAskService,");
    const fab = web("components/me/AddProjectFab.tsx");
    expect(fab).toContain('href="/me/requests/new"');
    expect(fab).toContain("{ADD_PROJECT}");
    // It springs in, and a reduced-motion visitor gets it in place.
    expect(fab).toContain("initial={reduced ? false : { opacity: 0, y: 28, scale: 0.9 }}");
  });
});
