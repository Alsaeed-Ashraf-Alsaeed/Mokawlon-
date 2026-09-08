// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { ComplaintForm } from "@/components/complaints/ComplaintForm";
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
          <Link href="/complaints/track" className="btn btn-primary">
            متابعة شكوى مقدمة
          </Link>
        }
      />

      <Container className="pb-[var(--section-y)] pt-11">
        {/* The commitments, first and in numbers. These are the same values
            stages 2 and 3 of the procedure state — held as data in one place so
            the headline and the procedure can never drift apart. */}
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {COMPLAINT_SLA.map((s) => (
            <div key={s.label} className="panel p-6">
              <dt className="text-sm text-ink-faint">{s.label}</dt>
              <dd className="mt-1.5 text-h3 font-extrabold text-accent">{s.value}</dd>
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

          <ol className="mt-8 grid gap-5 lg:grid-cols-3">
            {COMPLAINT_PROCEDURE.map((step) => (
              <li key={step.title} className="panel lift p-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-h3 font-bold">{step.title}</h3>
                  <span className="rounded-full bg-accent-soft px-3.5 py-1.5 text-sm font-bold text-accent">
                    {step.time}
                  </span>
                </div>
                <p className="mt-3 leading-relaxed text-ink-muted">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ------------------------------------------------------ the form */}
        <section className="mt-14 scroll-mt-24" id="form" aria-labelledby="form-title">
          <h2 id="form-title" className="text-h2 font-extrabold">
            نموذج تقديم الشكوى
          </h2>
          <p className="mt-3 max-w-3xl leading-relaxed text-ink-muted">
            الحقول المعلّمة بـ <span className="text-red-600">*</span> مطلوبة.
            يصدر رقم قيد الشكوى فور الإرسال ويظهر لك على الشاشة مباشرة.
          </p>

          <div className="mt-8 max-w-3xl">
            <ComplaintForm />
          </div>
        </section>

        {/* --------------------------------------------------- other routes */}
        <section className="mt-14 panel band-deep p-8 sm:p-10">
          <h2 className="text-h3 font-extrabold text-white">قنوات أخرى للشكوى</h2>
          <p className="mt-3 max-w-3xl leading-relaxed text-white/70">
            إن تعذر عليك استخدام النموذج، أو رغبت في تقديم شكواك هاتفياً، فريق
            الامتثال يستقبل الشكاوى ويقيدها في السجل نيابة عنك بنفس الإجراءات
            ونفس المدد.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <a href={`tel:${SUPPORT_PHONE}`} className="btn bg-white text-accent-strong hover:bg-tint">
              اتصال — {SUPPORT_PHONE_DISPLAY}
            </a>
            <a
              href={`https://wa.me/${SUPPORT_PHONE.replace("+", "")}`}
              rel="noreferrer"
              className="btn border border-white/25 text-white hover:border-white/60 hover:bg-white/10"
            >
              واتساب
            </a>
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
        <p className="mt-10 rounded-2xl border border-line bg-ground px-5 py-4 text-sm leading-relaxed text-ink-muted">
          صفحة الشكاوى وإجراءاتها ومددها منشورة استيفاءً لما تقتضيه المادة
          الثامنة من اللائحة التنظيمية للتسويق والإعلانات العقارية الصادرة عن
          الهيئة العامة للعقار. الوثيقة الكاملة في{" "}
          <Link href="/complaints/policy" className="link-rule font-semibold text-accent">
            سياسة معالجة الشكاوى
          </Link>
          .
        </p>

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
