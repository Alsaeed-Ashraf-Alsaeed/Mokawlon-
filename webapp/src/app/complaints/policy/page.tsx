// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { COMPLAINT_POLICY, COMPLAINT_SLA } from "@/lib/models/complaint";

/**
 * سياسة معالجة الشكاوى — the complaints policy as a document.
 *
 * `/complaints` is the working page: it takes a complaint and states the
 * stages. This is the instrument behind it — scope, who may complain, what the
 * platform can and cannot do, what rights the complainant keeps, how long the
 * record is held. Two pages rather than one because they answer different
 * questions: a person in trouble needs the form, and a regulator deciding
 * whether the mechanism is real needs the terms it operates under. Merging
 * them buries the form under a page of policy.
 *
 * Static, like `/support` and for the same reason: this has to render when the
 * rest of the platform is having a bad day, because that is when people come
 * looking for it.
 */

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "سياسة معالجة الشكاوى",
  description:
    "سياسة منصة مقاولون في استقبال الشكاوى ومعالجتها: نطاقها، ومن يحق له تقديمها، وقيدها، وإجراءات معالجتها ومددها، وحقوق مقدم الشكوى، وسرية الشكاوى وحفظها.",
  alternates: { canonical: "/complaints/policy" },
};

export default function ComplaintsPolicyPage() {
  return (
    <main>
      <PageHero
        crumbs={[
          { label: "الرئيسية", href: "/" },
          { label: "الشكاوى", href: "/complaints" },
          { label: "سياسة معالجة الشكاوى" },
        ]}
        eyebrow="وثيقة معتمدة"
        title="سياسة معالجة الشكاوى"
        lede="الوثيقة التي تنظم استقبال الشكاوى في منصة مقاولون ومعالجتها والبت فيها، وحقوق مقدم الشكوى في كل مرحلة."
        action={
          <Link href="/complaints" className="btn btn-primary">
            تقديم شكوى
          </Link>
        }
      />

      <Container width="prose" className="pb-[var(--section-y)] pt-11">
        {/* The legal basis, first and stated plainly. A policy that does not
            name the regulation it satisfies leaves the reader to guess whether
            it was written for them or for a lawyer. */}
        <div className="panel p-7">
          <p className="eyebrow mb-3">السند النظامي</p>
          <p className="leading-relaxed text-ink-muted">
            صدرت هذه السياسة استيفاءً لما تقتضيه{" "}
            <strong className="font-semibold text-ink">
              اللائحة التنظيمية للتسويق والإعلانات العقارية
            </strong>{" "}
            الصادرة عن الهيئة العامة للعقار، وعلى وجه الخصوص ما ورد في{" "}
            <strong className="font-semibold text-ink">المادة الثامنة</strong>{" "}
            من التزام المنصات الإلكترونية العقارية بإتاحة صفحة لاستقبال الشكاوى
            تتضمن نموذج تقديم الشكوى، ورقم قيد الشكوى وتاريخها، والإجراءات التي
            تمت بشأنها ومدة معالجتها.
          </p>
        </div>

        <dl className="mt-8 grid gap-4 sm:grid-cols-2">
          {COMPLAINT_SLA.map((s) => (
            <div key={s.label} className="card p-5">
              <dt className="text-sm text-ink-faint">{s.label}</dt>
              <dd className="mt-1.5 text-h3 font-extrabold text-accent">{s.value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-12 flex flex-col gap-10">
          {COMPLAINT_POLICY.map((section) => (
            <section key={section.title}>
              <h2 className="text-h3 font-extrabold">{section.title}</h2>
              <div className="mt-4 flex flex-col gap-3.5">
                {section.body.map((para, i) => (
                  <p key={i} className="leading-relaxed text-ink-muted">
                    {para}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="panel band-deep mt-14 p-8">
          <h2 className="text-h3 font-extrabold text-white">
            التصعيد إلى الهيئة العامة للعقار
          </h2>
          <p className="mt-3 leading-relaxed text-white/70">
            تقديم الشكوى إلى المنصة لا يسقط حقك في التقدم بها مباشرة إلى الجهة
            المختصة ولا يشترط استنفاده. الهيئة العامة للعقار: الرقم الموحد{" "}
            <span dir="ltr" className="font-semibold text-white tabular-nums">
              19911
            </span>{" "}
            —{" "}
            <a
              href="https://rega.gov.sa"
              rel="noreferrer nofollow"
              className="font-semibold text-tint underline underline-offset-4"
            >
              rega.gov.sa
            </a>
          </p>
        </div>

        <p className="mt-10 text-sm leading-relaxed text-ink-faint">
          لتقديم شكوى انظر{" "}
          <Link href="/complaints" className="link-rule font-semibold text-accent">
            صفحة الشكاوى
          </Link>
          ، ولمتابعة شكوى مقدمة انظر{" "}
          <Link href="/complaints/track" className="link-rule font-semibold text-accent">
            متابعة الشكوى
          </Link>
          . ولمعرفة ما تلتزم به المنصة تجاهك بوجه عام انظر{" "}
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
