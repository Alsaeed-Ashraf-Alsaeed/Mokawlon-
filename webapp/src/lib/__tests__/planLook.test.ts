// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The payment plan's board as the app draws it (plan_widgets.dart, project_plan_page.dart), in the site's look: the summary's
// words and figures, its bar a scale of a full-width fill (never a width), each milestone's number, its chip in the app's
// inks and mark, a submitted one's amber edge, the agreement's banner and the ask to delete in their bands, «المراحل».
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("@/components/me/planChoice", () => ({ loadPlanEngine: async () => ({}) }));
vi.mock("@/components/ImagePicker", () => ({ ImagePicker: function ImagePicker() { return null; } }));

import * as board from "@/components/me/PlanBoard";
import { doneCount, dueTotal, STAGE_STATUS_LABEL, type StageStatus } from "@/lib/models/projectPlan";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const WIDGETS = repo("mobile-app/lib/ui/widgets/project_plan/plan_widgets.dart");
const PAGE = repo("mobile-app/lib/ui/pages/project_plan_page.dart");
const STATUSES: StageStatus[] = ["pending", "inProgress", "submitted", "approved", "paid"];

const stage = (id: string, status: StageStatus, amount: number, extra: Record<string, unknown> = {}) =>
  ({ id, apiId: `api-${id}`, title: `مرحلة ${id}`, amount, status, updatedAt: "", note: "", dueAt: "", photos: [], ...extra });
const plan = (extra: Record<string, unknown> = {}) => ({
  contractorPhone: "", contractorName: "مؤسسة السباكة", createdAt: "", myRole: "customer", acceptedByContractor: true,
  stages: [stage("s1", "paid", 6000), stage("s2", "approved", 8000), stage("s3", "submitted", 14000), stage("s4", "inProgress", 12000), stage("s5", "pending", 8000)],
  ...extra,
});
const draw = (initial: unknown) =>
  renderToStaticMarkup(createElement(board.PlanBoard, { customerPhone: "", serviceDate: "p", viewer: "", initial } as never));
/** A Dart switch's answers, by status: `case StageStatus.x: return …;`. */
function dartSwitch(fn: string): Record<string, string> {
  const body = WIDGETS.slice(WIDGETS.indexOf(fn), WIDGETS.indexOf("\n}\n", WIDGETS.indexOf(fn)));
  return Object.fromEntries([...body.matchAll(/case StageStatus\.(\w+):\s*return ([^;]+);/g)].map(([, s, v]) => [s, v.trim()]));
}
/** A Dart colour as the site's class names it. */
const ink = (dart: string) =>
  ({ "AppTheme.accent": "accent", "AppTheme.tint": "tint", "Colors.white": "white" } as Record<string, string>)[dart] ??
  `[#${/0xFF([0-9A-F]{6})/.exec(dart)![1]}]`;

describe("the summary, in the app's words", () => {
  it("the total, the approved share under its bar, what is paid and what is owed now", () => {
    const html = draw(plan());
    expect(html).toContain(`>${board.PLAN_TOTAL_CAPTION}</span>`);
    expect(html).toContain(">48,000 ريال</div>");
    expect(html).toContain(`>${board.approvedLine(2, 5)}</p>`);
    expect(html).toMatch(new RegExp(`<dt[^>]*>${board.PAID_METRIC}</dt><dd[^>]*text-accent[^>]*>6,000 ريال</dd>`));
    expect(html).toMatch(new RegExp(`<dt[^>]*>${board.DUE_METRIC}</dt><dd[^>]*text-\\[#B07A05\\][^>]*>8,000 ريال</dd>`));
    // The model's sums are the app's getters: approved counts a paid one too; owed is the approved ones not yet paid.
    expect([doneCount(plan() as never), dueTotal(plan() as never)]).toEqual([2, 8000]);
    expect(repo("mobile-app/lib/data/models/project_plan_model.dart")).toMatch(/num get dueAmount \{[\s\S]*?if \(stage\.status == StageStatus\.approved\) total \+= stage\.amount;/);
    expect(repo("mobile-app/lib/data/models/project_plan_model.dart")).toContain("bool get isApproved => status == StageStatus.approved || isPaid;");
    const summary = WIDGETS.slice(WIDGETS.indexOf("class PlanSummaryCard"), WIDGETS.indexOf("class _Metric"));
    expect(summary).toContain(`'${board.PLAN_TOTAL_CAPTION}',`);
    // The line's words are the site's function's, held to the Dart's interpolation (the two counts as the Dart names them).
    const asDart = board.approvedLine("${plan.approvedCount}" as unknown as number, "${plan.stages.length}" as unknown as number);
    expect(summary).toContain(`'${asDart}',`);
    expect(summary).toContain(`label: '${board.PAID_METRIC}',\n                  value: formatRiyals(plan.paidAmount),`);
    expect(summary).toContain(`label: '${board.DUE_METRIC}',\n                  value: formatRiyals(plan.dueAmount),\n                  color: const Color(0xFFB07A05),`);
    expect(summary).toContain("value: plan.progress,");
    expect(board.riyals(12000.4)).toBe("12,000 ريال");
  });

  it("the bar is a scale of a full-width fill from the start, never a width, and grows on first paint", () => {
    const bar = draw(plan()).match(/<div data-bar="" class="([^"]*)" style="([^"]*)"/)!;
    expect(bar[2]).toBe("--progress:0.4");
    for (const c of ["w-full", "origin-right", "scale-x-[var(--progress)]", "transition-[scale]", "starting:scale-x-0"]) expect(bar[1].split(" "), c).toContain(c);
    expect(draw(plan({ stages: [] }))).toContain('style="--progress:0"');
    const src = readFileSync(join(SRC, "components/me/PlanBoard.tsx"), "utf8");
    expect(src).not.toMatch(/transition-\[width\]|width: `\$\{/);
  });
});

describe("a milestone, as the app's tile", () => {
  it("each status's chip wears the app's inks and its mark, with the status's word", () => {
    const fg = dartSwitch("Color stageForeground(");
    const bg = dartSwitch("Color stageBackground(");
    const icon = dartSwitch("IconData stageIcon(");
    for (const s of STATUSES) {
      expect(board.STAGE_CHIP[s].split(" "), s).toEqual([`bg-${ink(bg[s])}`, `text-${ink(fg[s])}`]);
      expect(`Icons.${board.STAGE_ICON[s]}`, s).toBe(icon[s]);
    }
    const html = draw(plan());
    for (const s of STATUSES) {
      const chip = html.match(new RegExp(`<span data-stage-chip="${s}" class="([^"]*)"><svg data-icon="([^"]*)"[\\s\\S]*?</svg>([^<]*)</span>`))!;
      expect(chip[1], s).toContain(board.STAGE_CHIP[s]);
      expect([chip[2], chip[3]], s).toEqual([board.STAGE_ICON[s], STAGE_STATUS_LABEL[s]]);
    }
  });

  it("a submitted milestone alone wears the app's amber edge; each is numbered in its group", () => {
    const html = draw(plan());
    const edged = [...html.matchAll(/<li data-stage="(\w+)" class="([^"]*)"/g)].filter(([, , c]) => c.includes("border-[#E0A612]")).map(([, s]) => s);
    expect(edged).toEqual(["submitted"]);
    expect(html.match(/<li data-stage="submitted" class="([^"]*)"/)![1]).toContain("border-[1.4px]");
    const tile = WIDGETS.slice(WIDGETS.indexOf("class StageTile"));
    expect(tile).toContain("color: stage.isSubmitted ? const Color(0xFFE0A612) : AppTheme.border,\n          width: stage.isSubmitted ? 1.4 : 1,");
    expect([...html.matchAll(/rounded-\[10px\][^"]*">(\d+)<\/span>/g)].map((m) => m[1])).toEqual(["1", "2", "3", "4", "5"]);
    expect(tile).toContain("'${index + 1}',");
  });

  it("the milestones under the app's «المراحل»", () => {
    expect(draw(plan())).toMatch(new RegExp(`<h2 [^>]*><span aria-hidden="true"[^>]*></span>${board.STAGES_TITLE}</h2>`));
    expect(PAGE).toContain(`Text('${board.STAGES_TITLE}', style: AppTheme.sectionTitle),`);
  });
});

describe("the bands", () => {
  it("agreed: the brand's light wash, a tick drawing in; waiting: the app's amber with its info mark", () => {
    const agreed = draw(plan()).match(/<div role="status" data-banner="accepted" class="([^"]*)">[\s\S]*?<svg data-icon="(\w+)"[^>]*class="([^"]*)"/)!;
    expect(agreed[1]).toContain("bg-accent-soft");
    expect([agreed[2], agreed[3].includes("check-draw")]).toEqual(["check", true]);
    const waiting = draw(plan({ acceptedByContractor: false })).match(/<div role="status" data-banner="waiting" class="([^"]*)">[\s\S]*?<svg data-icon="(\w+)"/)!;
    expect(waiting[1]).toContain("bg-[#FBF0D6]/70");
    expect(waiting[2]).toBe("info_outline");
    const banner = WIDGETS.slice(WIDGETS.indexOf("class PlanAcceptanceBanner"), WIDGETS.indexOf("class StageTile"));
    expect(banner).toContain("accepted ? Icons.handshake_outlined : Icons.info_outline,");
    expect(banner).toContain("color: accepted ? AppTheme.tint : const Color(0xFFFBF0D6),");
  });

  it("an ask to delete the schedule is the app's red band with its bin, on either side", () => {
    const asked = { everAccepted: true, closeAskedAt: "2026-11-08T10:00:00.000Z", stages: [stage("s1", "pending", 1000)] };
    for (const role of ["customer", "contractor"]) {
      const band = draw(plan({ ...asked, myRole: role })).match(/<div role="status" data-band="close" class="([^"]*)">[\s\S]*?<svg data-icon="(\w+)"/)!;
      expect(band[1], role).toContain("bg-[#fff5f5]");
      expect(band[2], role).toBe("delete_outline");
    }
    const panel = PAGE.slice(PAGE.indexOf("Widget _closeAskPanel("));
    expect(panel).toContain("decoration: BoxDecoration(color: Colors.red.shade50, borderRadius: AppTheme.radius),");
    expect(panel).toContain("Icon(Icons.delete_outline, size: 18.r, color: Colors.red.shade700),");
  });
});

describe("the two plan pages", () => {
  const pages = ["app/me/requests/[date]/plan/page.tsx", "app/me/offers/[id]/plan/page.tsx"];
  const site = (p: string) => readFileSync(join(SRC, p), "utf8");

  it("read the schedule again when shown again, as the app's _ProjectPlanView does (ReadsAgainWhenShown)", () => {
    expect(PAGE).toContain("class _ProjectPlanViewState extends State<_ProjectPlanView> with ReadsAgainWhenShown<_ProjectPlanView> {");
    for (const p of pages) {
      expect(site(p), p).toContain('import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";');
      expect(site(p).split("<ReadsAgainWhenShown />").length - 1, p).toBe(1);
    }
  });

  it("go back to their list by a quiet pill whose arrow points back (right, in Arabic)", () => {
    for (const p of pages) {
      const link = site(p).match(/<Link href="\/me\/(?:requests|offers)" className="([^"]*)">/)![1].split(" ");
      for (const c of ["btn", "btn-quiet", "before:content-['→']"]) expect(link, `${p} ${c}`).toContain(c);
    }
  });
});
