// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { TERMS } from "@/lib/generated/legal";
import { LegalText } from "@/components/LegalText";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "الشروط والأحكام",
  description: "اتفاقية استخدام منصة مقاولون.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <main>
      <PageHero
        width="prose"
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "الشروط والأحكام" }]}
        eyebrow="مستند قانوني"
        title="الشروط والأحكام"
      />

      <Container width="prose" className="pb-[var(--section-y)] pt-11">
        <LegalText text={TERMS} />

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
