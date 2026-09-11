// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { PRIVACY } from "@/lib/generated/legal";
import { LegalText } from "@/components/LegalText";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description: "البيانات التي تجمعها منصة مقاولون، وسبب جمعها، وكيف يمكنك حذفها.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <main>
      <PageHero
        width="prose"
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "سياسة الخصوصية" }]}
        eyebrow="مستند قانوني"
        title="سياسة الخصوصية"
      />

      <Container width="prose" className="pb-[var(--section-y)] pt-11">
        <p className="mb-8 text-sm text-ink-muted">
          النص أدناه مطابق لما يعرضه التطبيق داخل: حسابي ← سياسة الخصوصية
        </p>
        <LegalText text={PRIVACY} />

        <div className="mt-14 border-t border-line/70 pt-8">
          <p className="text-sm text-ink-muted">
            عندك سؤال عن هذا المستند؟{" "}
            <Link href="/support" spinner={false} className="font-semibold text-accent">
              تواصل مع الدعم
            </Link>
            .
          </p>
        </div>
      </Container>
    </main>
  );
}
