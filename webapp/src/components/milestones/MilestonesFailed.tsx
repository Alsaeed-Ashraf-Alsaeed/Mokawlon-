// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «مراحل المشروع» when its first read found no page (the app's `_waiting` with `_failed`, project_milestones_page.dart): a flag,
 * why in the app's words (milestoneFailureText: «تعذّر إتمام هذا الإجراء، …» for a chat that is not there for the visitor, the
 * general line for anything else), and «إعادة المحاولة». The press reads the page again as opening it does — the server's same
 * two reads, in the visitor's one transaction (`router.refresh`) — its spinner turning while they run, as the app's page turns
 * its own; the page that comes stands in its place, and a failure again says so again. Nothing is read before the press.
 */
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { MorphButton } from "@/components/ui/MorphButton";

/** The app's button under the failure (`milestonesRetry`). */
export const MILESTONES_RETRY = "إعادة المحاولة";

export function MilestonesFailed({ text }: { text: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div
      data-milestones-failed=""
      className="rise-in mx-auto flex max-w-md flex-col items-center rounded-[var(--radius-panel)] border border-card-edge bg-surface/85 px-6 py-12 text-center shadow-[var(--shadow-soft)] backdrop-blur-md"
    >
      <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-ink/[0.05] text-ink-faint">
        <svg viewBox="0 0 24 24" className="size-7">
          <path d="M5 21V4m0 0h11l-2 4 2 4H5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <p className="mt-4 text-[0.95rem] leading-relaxed text-ink-muted">{text}</p>
      <MorphButton
        state={pending ? "busy" : "idle"}
        variant="outline"
        busyLabel={MILESTONES_RETRY}
        doneLabel={MILESTONES_RETRY}
        onClick={() => start(() => router.refresh())}
        className="mt-5"
      >
        {MILESTONES_RETRY}
      </MorphButton>
    </div>
  );
}
