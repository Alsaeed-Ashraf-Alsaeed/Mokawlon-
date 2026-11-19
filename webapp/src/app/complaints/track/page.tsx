// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { ComplaintTracker } from "@/components/complaints/ComplaintTracker";
import { Magnetic } from "@/components/ui/Magnetic";

/**
 * Following a complaint that has already been registered.
 *
 * The other half of REGA's points 4 and 5: issuing a registration number and a
 * registration date only means something if the person holding them can come
 * back and use them. This page is also where the published procedure becomes
 * checkable — the stage list it renders is the server-written timeline, not a
 * restatement of the promise.
 */

export const metadata: Metadata = {
  title: "متابعة شكوى",
  description:
    "تابع حالة شكواك المقدمة لمنصة مقاولون برقم القيد ورقم الجوال، واطلع على تاريخ القيد وسجل الإجراءات ونتيجة المعالجة.",
  alternates: { canonical: "/complaints/track" },
};

export default function TrackComplaintPage() {
  return (
    <main>
      <PageHero
        crumbs={[
          { label: "الرئيسية", href: "/" },
          { label: "الشكاوى", href: "/complaints" },
          { label: "متابعة شكوى" },
        ]}
        eyebrow="سجل الشكاوى"
        title="متابعة شكوى"
        lede="أدخل رقم قيد الشكوى ورقم الجوال الذي قدمتها به لعرض حالتها وتاريخ قيدها وسجل الإجراءات المتخذة بشأنها."
        action={
          <Magnetic>
            <Link href="/complaints" className="btn btn-primary">
              تقديم شكوى جديدة
            </Link>
          </Magnetic>
        }
      />

      <Container width="prose" className="pb-[var(--section-y)] pt-11">
        {/* The lookup on a stage of the brand's light, as the complaint form
            is: its card and its result float on the mesh over a dot field. */}
        <div className="mesh in-view-fade relative isolate rounded-[var(--radius-hero)] border border-card-edge p-3 shadow-soft sm:p-6">
          <div aria-hidden="true" className="dot-grid absolute inset-0 -z-10 rounded-[inherit] opacity-60" />
          <ComplaintTracker />
        </div>

        {/* Why the phone is asked for, on a lit card beside a lock. */}
        <div className="edge-light in-view-fade mt-10 flex items-start gap-4 rounded-[var(--radius-panel)] border border-card-edge bg-ground-warm px-5 py-5 sm:px-6">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="10" width="16" height="11" rx="2.5" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3" />
            </svg>
          </span>
          <p className="text-sm leading-relaxed text-ink-muted">
            نطلب رقم الجوال مع رقم القيد لأن الشكوى تحتوي على بياناتك الشخصية
            وتفاصيل نزاع، ولا يجوز أن يطّلع عليها أحد سواك. إن فقدت رقم القيد
            اتصل بنا على{" "}
            <a href="tel:+966559020008" dir="ltr" className="whitespace-nowrap font-semibold text-accent">
              +966 55 902 0008
            </a>{" "}
            ومعك رقم الجوال الذي قدمت به الشكوى.
          </p>
        </div>
      </Container>
    </main>
  );
}
