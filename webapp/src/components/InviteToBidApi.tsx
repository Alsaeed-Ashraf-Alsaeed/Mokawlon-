// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «ادعُ للتقديم على مشروع» on a build for the new backend (W-8l): the app's
 * InviteToBidSheet (webapp/spec/contractors.md, Journey 10). The button opens a
 * sheet of the customer's OPEN projects (D9), each with «ادعُ للتقديم» or, once
 * invited from this browser, a disabled «تمت الدعوة»; a choice sends the
 * invitation (POST /requests/:id/invitations, 0345), and the sheet closes on the
 * answer with its sentence — the app's three and the four agreed with the phone
 * lane (lib/models/inviteToBid.ts). The projects are read when the sheet opens,
 * not with the page: a visitor who never opens it costs nothing.
 *
 * Nothing of the visitor is sent but the session: the API knows the customer,
 * and the contractor's notice is the server's copy. No Firebase in its reach.
 *
 * A contractor whose offer on the project was refused, or who withdrew it, is not invited to it again (0510, the app's 4a6279ca9):
 * that answer opens an alert over the sheet (V's Dialog, outside the sheet's own tree so its Escape and Tab are the alert's alone),
 * «حسنًا» closes it, and the sheet and its row stay as they were.
 */
import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { requireNafath } from "@/components/me/nafath/requireNafath";
import { Dialog } from "@/components/ui/Dialog";
import { inviteToBid, myOpenProjects, type OpenProject } from "@/lib/api/invitations";
import {
  INVITE_CLOSED_QUOTE, INVITE_COPY, inviteResult, markInvited, projectBudget, projectsLanded, wasInvited, type FlagStore, type InviteSheet,
} from "@/lib/models/inviteToBid";

const flags = (): FlagStore | null => {
  try { return window.localStorage; } catch { return null; }
};

/** Tab and Shift+Tab kept inside the open sheet, which is `aria-modal`: from the last control to the first and back. */
function keepTabInside(e: React.KeyboardEvent<HTMLDivElement>) {
  if (e.key !== "Tab") return;
  const all = e.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled])");
  if (all.length === 0) return;
  const first = all[0];
  const last = all[all.length - 1];
  const at = document.activeElement;
  if (e.shiftKey && (at === first || at === e.currentTarget)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && at === last) {
    e.preventDefault();
    first.focus();
  }
}

export function InviteToBidApi({ contractorId, contractorName, className }: {
  contractorId: string;
  contractorName: string;
  className?: string;
}) {
  const [sheet, setSheet] = useState<InviteSheet | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  // The alert over the sheet (a contractor whose offer is closed on the project): its words are kept while it leaves.
  const [alerted, setAlerted] = useState<{ open: boolean; text: string }>({ open: false, text: "" });
  // Re-drawn after a choice: the browser's flags are read during render, wrapped in their own try/catch.
  const [, setMarks] = useState(0);
  // The sheet's own element, kept so focus can come back into it when the alert over it closes (`closeAlert`).
  const sheetEl = useRef<HTMLDivElement | null>(null);
  const focusOnOpen = useCallback((dialog: HTMLDivElement | null) => {
    sheetEl.current = dialog;
    dialog?.focus();
  }, []);
  // Focus goes back to the button that opened the sheet when it closes, as a dialog's should.
  const opener = useRef<HTMLButtonElement>(null);
  // Whether a sheet is open now: an answer that closes it closes only one still open, so a visitor who closed it
  // while the invitation was out keeps the focus where they moved it (the W-8i review's G3). A ref, not the state: it
  // is read after an await, and never inside a state updater, which StrictMode runs twice.
  const isOpen = useRef(false);

  function close() {
    isOpen.current = false;
    setSheet(null);
    opener.current?.focus();
  }

  /** The alert closes («حسنًا», Escape): focus goes back into the sheet it was over (or to the button that opened the sheet, if it
   *  is gone), so the sheet's own Escape and Tab keep hearing the keyboard. The row's button was disabled while the ask was out, so
   *  the alert may have opened with focus nowhere, and its modal gives focus back to whatever had it (`useModal`): the page's body. */
  function closeAlert() {
    setAlerted((a) => ({ ...a, open: false }));
    (isOpen.current ? sheetEl.current : opener.current)?.focus();
  }

  async function open() {
    isOpen.current = true;
    setSaid(null);
    setSheet({ state: "loading" });
    const r = await myOpenProjects();
    setSheet((now) => projectsLanded(now, r));
  }

  async function invite(project: OpenProject) {
    setBusy(project.id);
    const r = await inviteToBid(project.id, contractorId);
    const out = inviteResult(r);
    setBusy(null);
    // A rule, said in an alert: the sheet and the row stay, nothing is marked invited, and the sheet's own line says nothing (and
    // loses what an earlier answer said there, so the alert never speaks about this row beside another row's old failure).
    if (out.alert) {
      setSaid(null);
      setAlerted({ open: true, text: out.message });
      return;
    }
    if (out.mark) { markInvited(flags(), contractorId, project.id); setMarks((n) => n + 1); }
    if (out.drop) {
      setSheet((s) => (s?.state === "ready" ? { state: "ready", projects: s.projects.filter((p) => p.id !== project.id) } : s));
    }
    if (out.close && isOpen.current) close();
    setSaid(out.message);
  }

  return (
    <div className={className}>
      {/* An invitation contacts the contractor: Nafath first (requireNafath; 0498), before the picker, so nobody picks a
          project to be refused at the end. */}
      <button ref={opener} type="button" onClick={async () => { if (await requireNafath()) await open(); }} className="btn btn-quiet w-full">
        {INVITE_COPY.open}
      </button>
      {said && sheet === null && <p role="status" className="mt-2 text-center text-sm text-ink-muted">{said}</p>}
      {sheet && createPortal(
        <div
          ref={focusOnOpen}
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-to-bid-title"
          tabIndex={-1}
          onKeyDown={(e) => { if (e.key === "Escape") close(); else keepTabInside(e); }}
          className="fixed inset-0 z-50 overflow-y-auto bg-ink/40 outline-none"
        >
          <div className="flex min-h-full items-end justify-center p-4 sm:items-center">
            <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
              <p id="invite-to-bid-title" className="text-center text-h3 font-bold text-ink">{INVITE_COPY.title(contractorName)}</p>
              <p className="mt-1 text-center text-sm text-ink-muted">{INVITE_COPY.subtitle}</p>
              {said && <p role="status" className="mt-3 text-center text-sm text-ink">{said}</p>}
              <div className="mt-4 space-y-3">
                {sheet.state === "loading" && <p className="py-6 text-center text-sm text-ink-muted">…</p>}
                {sheet.state === "failed" && <p className="py-6 text-center text-sm text-ink-muted">{INVITE_COPY.loadFailed}</p>}
                {sheet.state === "ready" && sheet.projects.length === 0 && (
                  <p className="py-6 text-center text-sm leading-7 text-ink-muted">{INVITE_COPY.empty}</p>
                )}
                {sheet.state === "ready" && sheet.projects.map((p) => {
                  const done = wasInvited(flags(), contractorId, p.id);
                  const budget = projectBudget(p);
                  return (
                    <div key={p.id} className="rounded-xl border border-line p-3">
                      <p className="line-clamp-2 text-sm leading-7 text-ink">{p.details}</p>
                      {budget && <p className="mt-1 text-xs text-ink-muted">{budget}</p>}
                      <button
                        type="button"
                        disabled={done || busy !== null}
                        onClick={() => invite(p)}
                        className={done ? "btn btn-outline mt-2 w-full" : "btn btn-primary mt-2 w-full"}
                      >
                        {done ? INVITE_COPY.invited : INVITE_COPY.invite}
                      </button>
                    </div>
                  );
                })}
              </div>
              <button type="button" onClick={close} className="btn btn-outline mt-4 w-full">إغلاق</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
      <Dialog
        open={alerted.open}
        role="alertdialog"
        title={INVITE_CLOSED_QUOTE.title}
        description={alerted.text}
        onClose={closeAlert}
        actions={
          <button
            type="button"
            onClick={closeAlert}
            className="btn btn-primary min-h-11 flex-1 rounded-full px-6 text-sm font-extrabold"
          >
            {INVITE_CLOSED_QUOTE.ok}
          </button>
        }
      />
    </div>
  );
}
