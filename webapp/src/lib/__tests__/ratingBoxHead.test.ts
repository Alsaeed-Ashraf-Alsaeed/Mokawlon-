// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CONTRACTOR'S RATING BOX NAMES THE CUSTOMER AND THE PROJECT (the owner's fix 14, 24 Nov 2026; the app's `RatingBoxHeader`,
// review_widgets.dart): the customer's box already said «قيّم <the contractor>», what the rating is for, and a chip with the project; the
// contractor's said «قيّم العميل» and nothing more. Now both are drawn from one head: the title «قيّم <name>» («قيّم العميل» where the
// name is not known), the line «تقييمك يساعد المقاولين الآخرين على معرفة العميل», and the project's chip. The names come from the door that
// already holds the project (the chat's room, the project's page, the customer's payment plan page): nothing is read for them. The hired
// contractor's plan page holds no project, so it reads D2 once for them, only where the box can open (contractorPlanNames.test.ts). Held
// here: the Dart's words and lines, the head, and each door of the site.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RateBoxBody } from "@/components/chat/RateInChat";
import { RateCustomerView, rateCustomerLine } from "@/components/RateCustomerCard";
import { ProjectChip, RatingBoxHeader } from "@/components/ratings/RatingBoxHeader";
import { rateStart } from "@/lib/models/chatAbout";
import { RATE_CUSTOMER_PURPOSE, RATE_CUSTOMER_TITLE, REVIEW_COPY, rateCustomerBoxTitle } from "@/lib/models/reviewCompose";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const app = (p: string) => repo(`mobile-app/lib/${p}`);
const site = (p: string) => readFileSync(join(SRC, p), "utf8");
const widgets = app("ui/widgets/reviews/review_widgets.dart");

const NO_HANDS = { onClose: () => {}, onRate: () => {}, onReviewed: () => {}, onReviewRefused: () => {}, onReviewSending: () => {} };
const CONTRACTOR = { requestId: "req-1", role: "contractor" as const };
const CUSTOMER = { requestId: "req-1", role: "customer" as const };
/** The chat's shell for one side, drawn as the page draws it. */
const shell = (box: typeof CONTRACTOR | typeof CUSTOMER, over: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(RateBoxBody, {
    view: { ...rateStart(box), box }, box, headingId: "h", otherId: "acc-b", otherName: "مؤسسة السباكة", projectTitle: "", ...NO_HANDS, ...over,
  } as never));

describe("the app's words and lines", () => {
  it("the two purposes, one line each, and the title's rule: «قيّم <name>», else «قيّم العميل»", () => {
    expect(widgets).toContain("const String kRateContractorPurpose = 'تقييمك يساعد غيرك على اختيار المقاول المناسب';");
    expect(widgets).toContain("const String kRateCustomerPurpose = 'تقييمك يساعد المقاولين الآخرين على معرفة العميل';");
    expect(widgets).toContain("String rateCustomerBoxTitle(String customerName) {\n  final String name = customerName.trim();\n  return name.isEmpty ? kRateCustomerTitle : 'قيّم $name';\n}");
    expect(RATE_CUSTOMER_PURPOSE).toBe("تقييمك يساعد المقاولين الآخرين على معرفة العميل");
    expect(REVIEW_COPY.lede).toBe("تقييمك يساعد غيرك على اختيار المقاول المناسب");
    expect(widgets).toContain(`const String kRateCustomerTitle = '${RATE_CUSTOMER_TITLE}';`);
  });

  it("the head: the title, the purpose, and the project's chip only when the project's line is not blank; two lines at most, the tint's third, its icon", () => {
    expect(widgets).toContain("key: const ValueKey<String>('rating-box-title'),");
    expect(widgets).toContain("key: const ValueKey<String>('rating-box-purpose'),");
    expect(widgets).toContain("key: const ValueKey<String>('rating-box-project'),");
    expect(widgets).toContain("if (projectSummary.trim().isNotEmpty) ...<Widget>[");
    expect(widgets).toContain("color: AppTheme.tint.withValues(alpha: 0.35),");
    expect(widgets).toContain("borderRadius: BorderRadius.circular(10.r),");
    expect(widgets).toContain("Icon(Icons.work_outline, size: 13.r, color: AppTheme.accent),");
    expect(widgets).toContain("maxLines: 2,\n                    overflow: TextOverflow.ellipsis,");
  });

  it("both boxes draw it: the customer's «قيّم <contractor>» with its purpose, the contractor's «قيّم <customer>» with its own", () => {
    expect(widgets).toContain(
      "RatingBoxHeader(\n                    title: 'قيّم ${widget.contractorName}',\n                    purpose: kRateContractorPurpose,\n                    projectSummary: widget.projectSummary,\n                  ),",
    );
    expect(widgets).toContain(
      "RatingBoxHeader(\n                    title: rateCustomerBoxTitle(widget.customerName),\n                    purpose: kRateCustomerPurpose,\n                    projectSummary: widget.projectSummary,\n                  ),",
    );
  });

  it("each door hands the box what it already holds: the chat's other side and its title, the project's poster and its label, the plan's two", () => {
    expect(app("ui/pages/chat_room_page.dart")).toContain("customerName: _otherName,\n              projectSummary: title,");
    expect(app("ui/widgets/applications_section.dart")).toContain("customerName: widget.askedService.posterFirstName,\n        projectSummary: _projectLabel,");
    expect(app("ui/widgets/project_plan/plan_entry_card.dart")).toContain(
      "customerName: askedService.posterFirstName,\n                  projectLabel: projectLabelOf(askedService.serviceDetails),",
    );
    const plan = app("ui/widgets/project_plan/plan_widgets.dart");
    expect(plan).toContain("projectSummary: widget.projectLabel,");
    expect(plan).toContain("customerName: widget.customerName,");
    // The plan's page hands the card what the door that opened it passed; the card's own box takes them from there.
    expect(app("ui/pages/project_plan_page.dart")).toContain("customerName: widget.customerName,\n            projectLabel: widget.projectLabel,\n            onRate:");
    // Where the page was opened with neither, the box says «قيّم العميل» and draws no chip (the app's own comment).
    expect(plan).toContain("neither: the box then says «قيّم العميل» and draws no chip.");
  });
});

describe("the title", () => {
  it("«قيّم <name>», trimmed; «قيّم العميل» for no name, a blank one, or none", () => {
    expect(rateCustomerBoxTitle("خالد")).toBe("قيّم خالد");
    expect(rateCustomerBoxTitle("  خالد  ")).toBe("قيّم خالد");
    for (const none of ["", "   ", undefined, null]) expect(rateCustomerBoxTitle(none), String(none)).toBe("قيّم العميل");
  });
});

describe("the head as drawn", () => {
  const html = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(RatingBoxHeader, { title: "قيّم خالد", purpose: RATE_CUSTOMER_PURPOSE, ...props } as never));

  it("the title as the heading (carrying the dialog's id when given), the purpose under it, and the chip when the project is known", () => {
    const named = html({ headingId: "h", projectSummary: "ترميم مطبخ كامل" });
    expect(named).toContain('<h2 id="h" data-rating-box="title"');
    expect(named).toContain(">قيّم خالد</h2>");
    expect(named).toContain(`data-rating-box="purpose" class="mt-1 text-sm text-ink-faint">${RATE_CUSTOMER_PURPOSE}</p>`);
    expect(named).toContain('data-rating-box="project"');
    expect(named).toContain('<span class="line-clamp-2 min-w-0 flex-1">ترميم مطبخ كامل</span>');
    expect(named.indexOf('data-rating-box="title"')).toBeLessThan(named.indexOf('data-rating-box="purpose"'));
    expect(named.indexOf('data-rating-box="purpose"')).toBeLessThan(named.indexOf('data-rating-box="project"'));
  });

  it("no chip for no project, or a blank one; none of its icon either", () => {
    for (const none of [undefined, "", "   "]) {
      const bare = html({ projectSummary: none });
      expect(bare, JSON.stringify(none)).not.toContain('data-rating-box="project"');
      expect(bare).not.toContain("<svg");
      // Nor the chip's gap: the head ends with the purpose, as the app's Column does (no SizedBox before a chip that is not drawn).
      expect(bare).not.toContain("mt-2.5");
      expect(bare.endsWith(`${RATE_CUSTOMER_PURPOSE}</p></div>`)).toBe(true);
    }
    expect(renderToStaticMarkup(createElement(ProjectChip, { summary: " " }))).toBe("");
  });
});

describe("the chat's shell", () => {
  it("the contractor's box: «قيّم <the customer>», the purpose, and the project's chip, from what the room holds; the dialog is labelled by the title", () => {
    const out = shell(CONTRACTOR, { customerName: "سلطان", projectTitle: "ترميم فيلا" });
    expect(out).toContain('<h2 id="h" data-rating-box="title"');
    expect(out).toContain(">قيّم سلطان</h2>");
    expect(out).toContain(`>${RATE_CUSTOMER_PURPOSE}</p>`);
    expect(out).toContain('<span class="line-clamp-2 min-w-0 flex-1">ترميم فيلا</span>');
    // The box under the head is the same one, and the old fixed title is gone.
    expect(out).toContain(REVIEW_COPY.send);
    expect(out).not.toContain(">قيّم العميل<");
  });

  it("with no name the title is «قيّم العميل», with no project there is no chip; the chat's `otherName` (a placeholder for a nameless party) is not the title", () => {
    const out = shell(CONTRACTOR, { otherName: "أحد المستخدمين" });
    expect(out).toContain(">قيّم العميل</h2>");
    expect(out).toContain(`>${RATE_CUSTOMER_PURPOSE}</p>`);
    expect(out).not.toContain('data-rating-box="project"');
    expect(out).not.toContain("أحد المستخدمين");
    expect(shell(CONTRACTOR, { customerName: "   " })).toContain(">قيّم العميل</h2>");
  });

  it("the customer's box keeps its own head (its form's «قيّم <contractor>»), and the project's chip is the same chip", () => {
    const out = shell(CUSTOMER, { projectTitle: "ترميم فيلا" });
    expect(out).toContain('id="h" class="sr-only">قيّم مؤسسة السباكة<');
    expect(out).toContain('data-rating-box="project"');
    expect(out).toContain('<span class="line-clamp-2 min-w-0 flex-1">ترميم فيلا</span>');
    expect(shell(CUSTOMER)).not.toContain('data-rating-box="project"');
    // The contractor's name never reaches the customer's side as a customer's.
    expect(shell(CUSTOMER, { customerName: "سلطان" })).not.toContain("قيّم سلطان");
  });

  it("the room hands the box the customer's name as it holds it: «حساب غير موجود» once the account is gone, the raw name otherwise (not the placeholder)", () => {
    const room = site("components/chat/ChatRoomApi.tsx");
    expect(room).toContain("customerName={closing.closure.gone ? GONE_NAME : otherName}");
    expect(room).toContain('projectTitle={about?.title || about?.summary || ""}\n        onClose={() => r.closed()}');
    expect(app("ui/pages/chat_room_page.dart")).toContain("String get _otherName => _otherGone ? ChatApi.gone : widget.otherName;");
  });
});

describe("the project's card, opened", () => {
  const view = (over: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(RateCustomerView, {
    status: "completed", standing: "owed", open: false, busy: false, notice: null, error: null, onOpen: () => {}, onRate: () => {}, ...over,
  } as never));

  it("closed it is the card it was (the title, how it ended, the button); opened it is the box, headed by the customer and the project", () => {
    const closed = view({ customerName: "خالد", projectSummary: "ترميم مطبخ" });
    expect(closed).toContain('<h2 class="font-bold">قيّم العميل</h2>');
    expect(closed).not.toContain("قيّم خالد");
    expect(closed).not.toContain('data-rating-box="project"');
    expect(closed).not.toContain(RATE_CUSTOMER_PURPOSE);
    const open = view({ open: true, customerName: "خالد", projectSummary: "ترميم مطبخ" });
    expect(open).toContain(">قيّم خالد</h2>");
    expect(open).toContain(`>${RATE_CUSTOMER_PURPOSE}</p>`);
    expect(open).toContain('<span class="line-clamp-2 min-w-0 flex-1">ترميم مطبخ</span>');
    expect(open).not.toContain('<h2 class="font-bold">');
    // «How it ended» is the closed card's line: the opened card is the box, whose head says what the rating is for (the review's L1).
    expect(closed).toContain(rateCustomerLine("completed"));
    expect(open).not.toContain(rateCustomerLine("completed"));
    expect(view({ open: true, status: "closed", customerName: "خالد" })).not.toContain(rateCustomerLine("closed"));
    expect(open).toContain(REVIEW_COPY.send);
  });

  it("opened with no name or project: «قيّم العميل», its purpose, no chip", () => {
    const open = view({ open: true });
    expect(open).toContain(">قيّم العميل</h2>");
    expect(open).toContain(`>${RATE_CUSTOMER_PURPOSE}</p>`);
    expect(open).not.toContain('data-rating-box="project"');
  });

  it("the card hands the box what the page read: the quote page passes D2's poster's first name and the project's line, and reads nothing more", () => {
    const quote = site("components/me/myQuote/MyQuoteView.tsx");
    expect(quote).toContain("customerName={view.customerName}\n              projectSummary={view.projectSummary}");
    expect(site("components/me/myQuote/readMyQuotePage.ts")).toContain("posterFirstName: d.posterFirstName,");
    // The two names are ONE function, which the hired contractor's plan page uses too (contractorPlanNames.test.ts), so both pages say the same words.
    const names = site("components/me/myQuote/myQuotePage.ts");
    expect(names).toContain('return { projectSummary: projectLabelOf(p.details), customerName: (p.posterFirstName ?? "").trim() };');
    expect(names).toContain("    ...ratingNamesOf(p),\n    sheet:");
  });
});
