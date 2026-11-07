// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { MeShell } from "@/components/me/MeShell";
import { MY_COMPLAINT_COPY, caseFacts } from "@/lib/models/myComplaintCase";
import { myComplaintCase } from "../../../../../../backend/core/src/complaints.ts";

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
      <dl className="panel grid gap-5 p-6 sm:grid-cols-2">
        {caseFacts(c).map((f) => (
          <div key={f.label}>
            <dt className="text-sm text-ink-faint">{f.label}</dt>
            {/* The number and the dates keep their left-to-right order inside the Arabic line; the status is Arabic. */}
            <dd className="mt-1 font-semibold tabular-nums">
              {f.label === MY_COMPLAINT_COPY.status ? f.value : <bdi dir="ltr">{f.value}</bdi>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 text-sm leading-relaxed text-ink-soft">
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
