// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { ComplaintTracker } from "@/components/complaints/ComplaintTracker";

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
          <Link href="/complaints" className="btn btn-primary">
            تقديم شكوى جديدة
          </Link>
        }
      />

      <Container width="prose" className="pb-[var(--section-y)] pt-11">
        <ComplaintTracker />

        <p className="mt-10 text-sm leading-relaxed text-ink-faint">
          نطلب رقم الجوال مع رقم القيد لأن الشكوى تحتوي على بياناتك الشخصية
          وتفاصيل نزاع، ولا يجوز أن يطّلع عليها أحد سواك. إن فقدت رقم القيد
          اتصل بنا على{" "}
          <a href="tel:+966559020008" dir="ltr" className="font-semibold text-accent">
            +966 55 902 0008
          </a>{" "}
          ومعك رقم الجوال الذي قدمت به الشكوى.
        </p>
      </Container>
    </main>
  );
}
