// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { ComplaintForm } from "@/components/complaints/ComplaintForm";
import { Magnetic } from "@/components/ui/Magnetic";
import { COMPLAINT_PROCEDURE, COMPLAINT_SLA } from "@/lib/models/complaint";

/**
 * The complaints page.
 *
 * Five of the eight points REGA refused the FAL licence on live here: a page
 * to receive complaints, a form to submit one, a registration number, a
 * registration date, and a published procedure for handling them. The first
 * two are this page and {@link ComplaintForm}; the number and the date are
 * issued by the server and shown on the receipt the form turns into; the
 * procedure is `COMPLAINT_PROCEDURE`, rendered below the form.
 *
 * The procedure is published *above* the fold and the form below it,
 * deliberately. A complaints page that opens with a form tells you how to
 * complain; one that opens with what will happen next tells you whether it is
 * worth your time — and it is the half a regulator is reading the page for.
 *
 * Not `force-static`: {@link ComplaintForm} is a client component that reaches
 * a Cloud Function, so the shell can be prerendered and is, by default. What
 * matters is that nothing on this page reads Firestore — like `/support`, it
 * has to render when the rest of the platform is having a bad day, because a
 * platform having a bad day is when people come here.
 */

const SUPPORT_PHONE = "+966559020008";
const SUPPORT_PHONE_DISPLAY = "‎+966 55 902 0008";

export const metadata: Metadata = {
  title: "تقديم شكوى",
  description:
    "قدّم شكواك على منصة مقاولون واحصل على رقم قيد وتاريخ قيد فوراً. إجراءات معالجة الشكاوى ومدد الرد معلنة، ويمكنك متابعة حالة شكواك في أي وقت.",
  alternates: { canonical: "/complaints" },
};

export default function ComplaintsPage() {
  return (
    <main>
      <PageHero
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "الشكاوى" }]}
        eyebrow="سجل الشكاوى"
        title="تقديم شكوى"
        lede="تستقبل منصة مقاولون شكاوى المستفيدين على مدار الساعة. تُقيَّد كل شكوى في سجل الشكاوى بمجرد إرسالها، ويصدر لها رقم قيد وتاريخ قيد تحتفظ بهما لمتابعتها."
        action={
          <Magnetic>
            <Link href="/complaints/track" className="btn btn-primary">
              متابعة شكوى مقدمة
            </Link>
          </Magnetic>
        }
      />

      <Container className="pb-[var(--section-y)] pt-11">
        {/* The commitments, first and in numbers. These are the same values
            stages 2 and 3 of the procedure state — held as data in one place so
            the headline and the procedure can never drift apart. They arrive
            as a wave, each a tile lit along its top edge; the value is set in
            the brand's gradient. (A dl's group holds only its dt and dd, so the
            light is the tile's own pseudo-element, not a span.) */}
        <dl className="reveal-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {COMPLAINT_SLA.map((s) => (
            <div
              key={s.label}
              className="tile bg-card p-6 before:absolute before:inset-x-6 before:top-0 before:h-px before:bg-gradient-to-l before:from-transparent before:via-accent/45 before:to-transparent"
            >
              <dt className="text-sm text-ink-faint">{s.label}</dt>
              <dd className="text-gradient mt-1.5 text-h3 font-extrabold">{s.value}</dd>
            </div>
          ))}
        </dl>

        {/* ------------------------------------------------- the procedure */}
        <section className="mt-12" aria-labelledby="procedure">
          <h2 id="procedure" className="text-h2 font-extrabold">
            إجراءات معالجة الشكاوى
          </h2>
          <p className="mt-3 max-w-3xl leading-relaxed text-ink-muted">
            هذه هي المراحل التي تمر بها كل شكوى تُقدَّم عبر المنصة، والمدة
            الملتزم بها في كل مرحلة. يُسجَّل في سجل الشكوى الإجراء المتخذ في كل
            مرحلة وتاريخه ومدة المعالجة الإجمالية، ويمكنك الاطلاع على ذلك كله
            من صفحة{" "}
            <Link href="/complaints/track" className="link-rule font-semibold text-accent">
              متابعة الشكوى
            </Link>
            . وللاطلاع على الوثيقة الكاملة انظر{" "}
            <Link href="/complaints/policy" className="link-rule font-semibold text-accent">
              سياسة معالجة الشكاوى
            </Link>
            .
          </p>

          {/* The stages arrive as a wave; each item arrives and the card
              inside it rises under the pointer, so the reveal's held transform
              never pins the hover. The time turns green with the card. */}
          <ol className="reveal-stagger mt-8 grid gap-5 lg:grid-cols-3">
            {COMPLAINT_PROCEDURE.map((step) => (
              <li key={step.title}>
                <div className="tile lift group h-full bg-card p-7">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-h3 font-bold">{step.title}</h3>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3.5 py-1.5 text-sm font-bold text-accent transition-colors duration-medium group-hover:bg-accent group-hover:text-white">
                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 7.5V12l3 2" />
                      </svg>
                      {step.time}
                    </span>
                  </div>
                  <p className="mt-3 leading-relaxed text-ink-muted">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* ------------------------------------------------------ the form */}
        {/* The form on a stage of the brand's light: its cards float on the
            mesh with a dot field behind them. No blur here — the form's own
            layers stay ordinary boxes. */}
        <section className="mt-14 scroll-mt-24" id="form" aria-labelledby="form-title">
          <div className="mesh in-view-fade relative isolate rounded-[var(--radius-hero)] border border-card-edge px-3 py-8 shadow-soft sm:px-6 sm:py-10 lg:py-14">
            <div aria-hidden="true" className="dot-grid absolute inset-0 -z-10 rounded-[inherit] opacity-60" />
            <div className="mx-auto max-w-3xl">
              <div className="px-2 sm:px-0">
                <h2 id="form-title" className="text-h2 font-extrabold">
                  نموذج تقديم الشكوى
                </h2>
                <p className="mt-3 max-w-3xl leading-relaxed text-ink-muted">
                  الحقول المعلّمة بـ <span className="text-red-600">*</span> مطلوبة.
                  يصدر رقم قيد الشكوى فور الإرسال ويظهر لك على الشاشة مباشرة.
                </p>
              </div>

              <div className="mt-8">
                <ComplaintForm />
              </div>
            </div>
          </div>
        </section>

        {/* --------------------------------------------------- other routes */}
        {/* The other routes on the deep mesh, as the support page's direct
            line is: the phone call is the one somebody stuck on the form is
            looking for. */}
        <section className="mesh-deep grain in-view-scale relative mt-14 overflow-hidden rounded-[var(--radius-hero)] p-8 shadow-overlay sm:p-10 lg:p-12">
          <div aria-hidden="true" className="dot-grid absolute inset-0 -z-10 opacity-40" />
          <div className="grid gap-7 lg:grid-cols-[1.25fr_0.75fr] lg:items-center">
            <div>
              <h2 className="text-h2 font-extrabold text-white">قنوات أخرى للشكوى</h2>
              <p className="mt-3 max-w-3xl leading-relaxed text-white/70">
                إن تعذر عليك استخدام النموذج، أو رغبت في تقديم شكواك هاتفياً، فريق
                الامتثال يستقبل الشكاوى ويقيدها في السجل نيابة عنك بنفس الإجراءات
                ونفس المدد.
              </p>
            </div>

            <div className="flex flex-wrap gap-3 lg:justify-end">
              <Magnetic>
                <a href={`tel:${SUPPORT_PHONE}`} className="btn bg-white text-accent-strong shadow-glow hover:bg-tint">
                  اتصال — {SUPPORT_PHONE_DISPLAY}
                </a>
              </Magnetic>
              <Magnetic>
                <a
                  href={`https://wa.me/${SUPPORT_PHONE.replace("+", "")}`}
                  rel="noreferrer"
                  className="btn glass-deep text-white hover:border-white/50"
                >
                  واتساب
                </a>
              </Magnetic>
            </div>
          </div>

          <p className="mt-7 border-t border-white/15 pt-6 leading-relaxed text-white/70">
            ولك في كل وقت الحق في التقدم بشكواك مباشرة إلى{" "}
            <strong className="font-semibold text-white">الهيئة العامة للعقار</strong>{" "}
            على الرقم الموحد{" "}
            <span dir="ltr" className="font-semibold tabular-nums text-white">
              19911
            </span>{" "}
            أو عبر موقع الهيئة{" "}
            <a
              href="https://rega.gov.sa"
              rel="noreferrer nofollow"
              className="font-semibold text-tint underline underline-offset-4"
            >
              rega.gov.sa
            </a>
            . تقديم الشكوى للمنصة لا يسقط هذا الحق ولا يشترط استنفاده.
          </p>
        </section>

        {/* The legal basis, stated on the working page and not only in the
            policy. A regulator arriving here should not have to click through
            to learn which clause this answers. */}
        <div className="edge-light in-view-fade mt-10 flex items-start gap-4 rounded-[var(--radius-panel)] border border-card-edge bg-ground-warm px-5 py-5 sm:px-6">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v18" />
              <path d="M7 21h10" />
              <path d="M5 7h14" />
              <path d="m5 7-3 7a3.2 3.2 0 0 0 6 0z" />
              <path d="m19 7-3 7a3.2 3.2 0 0 0 6 0z" />
            </svg>
          </span>
          <p className="text-sm leading-relaxed text-ink-muted">
            صفحة الشكاوى وإجراءاتها ومددها منشورة استيفاءً لما تقتضيه المادة
            الثامنة من اللائحة التنظيمية للتسويق والإعلانات العقارية الصادرة عن
            الهيئة العامة للعقار. الوثيقة الكاملة في{" "}
            <Link href="/complaints/policy" className="link-rule font-semibold text-accent">
              سياسة معالجة الشكاوى
            </Link>
            .
          </p>
        </div>

        <p className="mt-6 text-sm text-ink-faint">
          للإبلاغ عن محتوى مخالف داخل التطبيق أو حذف حسابك، انظر{" "}
          <Link href="/support" className="link-rule font-semibold text-accent">
            صفحة الدعم
          </Link>
          . وللاطلاع على التزاماتنا، انظر{" "}
          <Link href="/terms" className="link-rule font-semibold text-accent">
            الشروط والأحكام
          </Link>{" "}
          و
          <Link href="/privacy" className="link-rule font-semibold text-accent">
            سياسة الخصوصية
          </Link>
          .
        </p>
      </Container>
    </main>
  );
}
