// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Inviting a contractor whose offer on the project the customer refused, or who withdrew it (0510; the owner, 23 Nov 2026,
// first-hand: «the user cna't reinvite»): the site half of the app's 4a6279ca9 (InviteToBidSheet, InviteRefusal.closedQuote).
// The API's 409 `quote_refused` / `quote_withdrawn` is read in an ALERT the customer closes with «حسنًا», not in the sheet's
// line; the sheet and its row stay, and the row is not marked invited. Every other answer is what it was.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { INVITE_CLOSED_QUOTE, inviteResult } from "@/lib/models/inviteToBid";
import type { ApiResult } from "@/lib/api/client";

const SRC = join(__dirname, "..", "..");
const APP = join(SRC, "..", "..", "mobile-app", "lib");
const no = (status: number, error: { code: string; reason?: string; field?: string }): ApiResult<{ invited: boolean }> =>
  ({ ok: false, status, error });
/** Adjacent Dart literals are one string: 'a' 'b' reads as 'ab'. */
const dart = (f: string) => readFileSync(join(APP, f), "utf8").replace(/'\s*\n\s*'/g, "");

describe("the app's words, word for word", () => {
  const sheet = dart("ui/widgets/request/invite_to_bid_sheet.dart");

  it("the two sentences are InviteRefusal.closedQuote, in its order; the alert's title and button are the sheet's", () => {
    expect(sheet).toContain(
      "static const List<String> closedQuote = <String>[\n    'رفضت عرض هذا المقاول على هذا المشروع، فلا يمكنك دعوته إليه مرة أخرى',\n"
        .replace(/'\s*\n\s*'/g, ""),
    );
    expect(sheet).toContain(`'${INVITE_CLOSED_QUOTE.refused}',`);
    expect(sheet).toContain(`'${INVITE_CLOSED_QUOTE.withdrawn}',`);
    expect(sheet.indexOf(INVITE_CLOSED_QUOTE.refused)).toBeLessThan(sheet.indexOf(INVITE_CLOSED_QUOTE.withdrawn));
    expect(sheet).toContain(`title: Text('${INVITE_CLOSED_QUOTE.title}',`);
    expect(sheet).toContain(`child: const Text('${INVITE_CLOSED_QUOTE.ok}')`);
  });

  it("each reason is mapped to its own sentence, as an alert; every other refusal is not one", () => {
    expect(sheet).toContain("if (error.status == 409 && error.reason == 'quote_refused') return InviteRefusal._(closedQuote[0], alert: true);");
    expect(sheet).toContain("if (error.status == 409 && error.reason == 'quote_withdrawn') return InviteRefusal._(closedQuote[1], alert: true);");
    // The app keeps the row (`dropsRow` false) and says nothing of it as invited: the project still takes everyone else.
    expect(sheet).toMatch(/static const List<String> closedQuote[^]*?quote_refused/);
  });
});

describe("what the answer says and does", () => {
  it("a refused offer: its sentence, an alert; the sheet stays, the row stays, nothing is marked invited", () => {
    expect(inviteResult(no(409, { code: "conflict", reason: "quote_refused" })))
      .toEqual({ message: INVITE_CLOSED_QUOTE.refused, mark: false, drop: false, close: false, alert: true });
  });

  it("a withdrawn offer: its own sentence, the same way", () => {
    expect(inviteResult(no(409, { code: "conflict", reason: "quote_withdrawn" })))
      .toEqual({ message: INVITE_CLOSED_QUOTE.withdrawn, mark: false, drop: false, close: false, alert: true });
  });

  it("the two sentences differ, and say who closed the offer", () => {
    expect(INVITE_CLOSED_QUOTE.refused).not.toBe(INVITE_CLOSED_QUOTE.withdrawn);
    expect(INVITE_CLOSED_QUOTE.refused).toContain("رفضت");
    expect(INVITE_CLOSED_QUOTE.withdrawn).toContain("سحب");
  });

  it("every other answer is as it was, and none is an alert (the seven sentences are pinned by inviteToBid.test.ts)", () => {
    for (const r of [
      no(404, { code: "not_found" }), no(404, { code: "not_found", field: "contractorId" }), no(409, { code: "conflict", reason: "self" }),
      no(409, { code: "conflict", reason: "not_open" }), no(429, { code: "invitation_limit" }), no(0, { code: "network" }), no(500, { code: "internal" }),
      { ok: true, status: 200, data: { invited: true } } as ApiResult<{ invited: boolean }>,
    ]) expect(inviteResult(r).alert, JSON.stringify(r)).toBeUndefined();
    // Read by its code and reason together: the reason on another code is a failure, not the rule.
    expect(inviteResult(no(409, { code: "invalid", reason: "quote_refused" })).alert).toBeUndefined();
    expect(inviteResult(no(409, { code: "invalid", reason: "quote_withdrawn" })).message).toBe("تعذر إرسال الدعوة، حاول مرة أخرى");
  });
});

describe("the view", () => {
  const view = readFileSync(join(SRC, "components", "InviteToBidApi.tsx"), "utf8");

  it("an alert answer opens V's alertdialog and returns before anything is marked, dropped, closed or said in the sheet", () => {
    const at = view.indexOf("if (out.alert) {");
    expect(at).toBeGreaterThan(view.indexOf("const out = inviteResult(r);"));
    expect(at).toBeLessThan(view.indexOf("if (out.mark)"));
    expect(at).toBeLessThan(view.indexOf("if (out.drop)"));
    expect(at).toBeLessThan(view.indexOf("if (out.close && isOpen.current) close();"));
    // The sheet's earlier line is cleared as the alert opens (the second review of push #6, L4): inviteAlertBehaviour.test.ts presses it.
    expect(view).toMatch(/if \(out\.alert\) \{\s+setSaid\(null\);\s+setAlerted\(\{ open: true, text: out\.message \}\);\s+return;\s+\}/);
    // The alert is open exactly while the state says so, and says the answer's own sentence.
    expect(view).toContain("open={alerted.open}");
    expect(view).toContain("description={alerted.text}");
    expect(view).toContain('role="alertdialog"');
    expect(view).toContain("title={INVITE_CLOSED_QUOTE.title}");
    expect(view).toContain("{INVITE_CLOSED_QUOTE.ok}");
  });

  it("every other answer is still said in the sheet's own line, as before: `setSaid(out.message)` follows the alert's early return", () => {
    expect(view).toContain("    setSaid(out.message);\n  }\n\n  return (");
    expect(view.indexOf("setSaid(out.message);")).toBeGreaterThan(view.indexOf("if (out.alert) {"));
    // The alert's own branch says nothing in that line, and CLEARS what an earlier answer said there (L4 of the second review of
    // push #6); every other answer, below it, still sets it.
    const branch = view.slice(view.indexOf("if (out.alert) {"), view.indexOf("if (out.mark)"));
    expect(branch.match(/setSaid\(/g)).toHaveLength(1);
    expect(branch).toContain("setSaid(null);");
    expect(branch).not.toContain("setSaid(out.message)");
    expect(branch).not.toContain("markInvited(");
    expect(view.match(/setSaid\(out\.message\)/g)).toHaveLength(1);
  });

  it("«حسنًا» and Escape close only the alert; it stands OUTSIDE the sheet's own tree, whose Escape would close the sheet", () => {
    // Both closers are `closeAlert`, which closes the alert's state and hands focus back into the sheet (L5 of the second review of
    // push #6); it never calls the sheet's own `close()` (inviteAlertBehaviour.test.ts presses both, and the sheet's Escape).
    expect(view).toContain("onClose={closeAlert}");
    expect(view).toContain("onClick={closeAlert}");
    const closer = view.slice(view.indexOf("function closeAlert() {"), view.indexOf("async function open()"));
    expect(closer).toContain("setAlerted((a) => ({ ...a, open: false }));");
    expect(closer).not.toMatch(/\bclose\(\)/);
    expect(view.match(/setAlerted\(\(a\) => \(\{ \.\.\.a, open: false \}\)\)/g)).toHaveLength(1);
    // After the sheet's portal and its closing `)}`, inside the component's root: not a child of the sheet's keydown handler.
    expect(view.indexOf("<Dialog")).toBeGreaterThan(view.indexOf("document.body,"));
    expect(view).not.toMatch(/onKeyDown=\{[^}]*alert/);
  });
});
