// منصة مقاولون — «محادثتك مع المستخدم هي العقد بينكما», said once in a dialog with «لا تظهر مرة أخرى» (the owner, 16 Nov 2026; the
// app's 440069ff, mobile-app/lib/ui/widgets/chat/chats_contract.dart's ChatsContractPrefs): owed at most once a run for an account,
// never again in this browser once its box is ticked, another account told once, a store that cannot be read owing it, no account
// never owed; drawn by nothing on the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ChatsContractDialog, claimContract, contractNeverAgain, contractNeverKey, contractOwed, contractShownKey, type ContractStore,
} from "@/components/chat/ChatsContract";

const A = "01a1cef7-0000-7000-8000-000000000001";
const B = "01a1cf00-0000-7000-8000-000000000002";

/** A browser store: a map, or one that refuses every read and write. */
function store(): ContractStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)); } };
}
const broken: ContractStore = {
  getItem: () => { throw new Error("SecurityError"); },
  setItem: () => { throw new Error("QuotaExceededError"); },
};
/** One run of the app: the tab's store and the page's memory, over the browser's lasting store. */
function runOf(device: ContractStore, tab: ContractStore = store()) {
  const memory = new Set<string>();
  return {
    owed: (account: string) => contractOwed(account, () => device, () => tab, memory),
    claim: (account: string) => claimContract(account, () => tab, memory),
    never: (account: string) => contractNeverAgain(account, () => device),
  };
}

describe("when the dialog is owed (ChatsContractPrefs)", () => {
  it("the first opening is owed, and once taken, not again in this run", () => {
    const run = runOf(store());
    expect(run.owed(A)).toBe(true);
    expect(run.claim(A)).toBe(true);
    expect(run.owed(A)).toBe(false);
    // Two asks at once: one dialog.
    expect(run.claim(A)).toBe(false);
  });

  it("left unticked: once a run, and again at the next run", () => {
    const device = store();
    const first = runOf(device);
    first.claim(A);
    expect(first.owed(A)).toBe(false);
    expect(runOf(device).owed(A)).toBe(true);
  });

  it("a reload in the same tab is the same run: the tab's store remembers it", () => {
    const device = store(), tab = store();
    runOf(device, tab).claim(A);
    expect(tab.map.get(contractShownKey(A))).toBe("1");
    expect(runOf(device, tab).owed(A)).toBe(false);
  });

  it("ticked: never again for this account in this browser; another account on it is told once", () => {
    const device = store();
    const run = runOf(device);
    run.claim(A);
    run.never(A);
    expect(device.map.get(contractNeverKey(A))).toBe("1");
    expect(contractNeverKey(A)).toBe(`chatsContractOff|${A}`);
    for (let i = 0; i < 3; i++) expect(runOf(device).owed(A)).toBe(false);
    const next = runOf(device);
    expect(next.owed(B)).toBe(true);
    next.claim(B);
    expect(next.owed(B)).toBe(false);
  });

  it("a store that cannot be read owes it, and the page's memory still keeps it to once", () => {
    const run = runOf(broken, broken);
    expect(run.owed(A)).toBe(true);
    expect(run.claim(A)).toBe(true);
    expect(run.owed(A)).toBe(false);
    // Two asks at once with no store to remember it: still one dialog.
    expect(run.claim(A)).toBe(false);
    // A box that cannot be kept is forgotten: owed again at the next run, as if left alone.
    run.never(A);
    expect(runOf(broken, broken).owed(A)).toBe(true);
  });

  it("no account is never owed", () => {
    expect(runOf(store()).owed("")).toBe(false);
  });
});

describe("the dialog", () => {
  it("draws nothing on the server: it opens in the visitor's browser, after the page is shown", () => {
    expect(renderToStaticMarkup(createElement(ChatsContractDialog, { account: A }))).toBe("");
  });

  it("asks only while the tab is shown, and again when it comes into view; however it closes, the box is read as left", () => {
    const src = readFileSync(join(__dirname, "..", "..", "components", "chat", "ChatsContract.tsx"), "utf8");
    expect(src.split("\n")[3]).toBe('"use client";');
    expect(src).toContain('if (document.visibilityState !== "visible") return;');
    expect(src).toContain('if (!contractOwed(account, device, run) || !claimContract(account, run)) return;');
    expect(src).toContain('document.addEventListener("visibilitychange", ask);');
    // The button, a tap beside it and Escape all go through `close`, which keeps a ticked box.
    expect(src).toContain("<MilestoneDialog open={open} onClose={close}");
    expect(src).toContain('<button type="button" onClick={close}');
    expect(src).toContain("if (never) contractNeverAgain(account, device);");
    // The box and its words are one control.
    expect(src).toMatch(/<label[^>]*>\s*<input\s+type="checkbox"/);
    // The app's: the same three moments.
    const dart = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/chat/chats_contract.dart"), "utf8");
    expect(dart).toContain("static String _neverKey(String account) => 'chatsContractOff|$account';");
    expect(dart).toContain("if (account.isEmpty || _shownThisRun.contains(account)) return false;");
    expect(dart).toContain("if (never) await ChatsContractPrefs.neverAgain(account);");
  });
});
