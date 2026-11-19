// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { MeShell } from "@/components/me/MeShell";
import { MY_COMPLAINT_COPY, caseFacts } from "@/lib/models/myComplaintCase";
import { myComplaintCase } from "../../../../../../backend/core/src/complaints.ts";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

export const dynamic = "force-dynamic";

/**
 * TAP GAP part 2: the case a complaint's notice opens, for a party to it — read as the visitor, in their own
 * transaction, through core's myComplaintCase (the door answers a party and nobody else). Anything else — a stranger,
 * no such case, the Firebase build, which has no such door — is this page's 404, one answer for all of them.
 */
export default async function MyComplaintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (signInFrom(process.env) !== "api") notFound();
  const found = await asVisitor((tx) => myComplaintCase(tx, id));
  if (!found) redirect(`/login?next=${encodeURIComponent(`/me/complaints/${id}`)}`);
  const c = found.value;
  if (!c) notFound();

  return (
    <MeShell title={MY_COMPLAINT_COPY.title}>
      {/* Reads again when the visitor comes back to the tab, as the app's page does (ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
      <dl className="stagger-in grid gap-3 sm:grid-cols-2">
        {caseFacts(c).map((f) => (
          <div key={f.label} className="rounded-2xl border border-card-edge bg-card p-5 shadow-[var(--shadow-inset-light),var(--shadow-soft)]">
            <dt className="text-sm text-ink-faint">{f.label}</dt>
            {/* The number and the dates keep their left-to-right order inside the Arabic line; the status is Arabic. */}
            {/* The state on a green chip: the dd itself, so the value stays the one expression either way. */}
            <dd className={`mt-1.5 font-semibold tabular-nums ${f.label === MY_COMPLAINT_COPY.status ? "inline-flex rounded-full bg-accent-soft px-3 py-1 text-sm text-accent" : ""}`}>
              {f.label === MY_COMPLAINT_COPY.status ? f.value : <bdi dir="ltr">{f.value}</bdi>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="rise-in mt-5 flex items-start gap-2.5 rounded-2xl border border-card-edge bg-ground-warm px-4 py-3.5 text-sm leading-relaxed text-ink-soft [--i:2]">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-accent">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
        {c.role === "complainant" ? MY_COMPLAINT_COPY.complainant : MY_COMPLAINT_COPY.respondent}
      </p>
      {c.role === "complainant" && (
        <div className="mt-4">
          <Link href="/complaints/track" className="btn btn-primary px-5 py-2 text-sm">{MY_COMPLAINT_COPY.track}</Link>
        </div>
      )}
    </MeShell>
  );
}
