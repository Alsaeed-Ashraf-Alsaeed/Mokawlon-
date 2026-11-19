// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
        {/* How far through the document the reader is: a hairline across the
            top of the window that grows with the scroll. Drawn only where it
            can move — elsewhere a still bar would read as a full one. */}
        <div
          aria-hidden="true"
          className="scroll-progress fixed inset-x-0 top-0 z-[55] hidden h-[3px] bg-gradient-to-l from-accent via-brand-splash to-tint motion-safe:supports-[animation-timeline:scroll()]:block"
        />

        {/* Where the same text lives in the app, beside a phone. */}
        <p className="mb-8 flex items-start gap-2.5 text-sm text-ink-muted">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-accent">
            <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
            <path d="M11 18.5h2" />
          </svg>
          النص أدناه مطابق لما يعرضه التطبيق داخل: حسابي ← سياسة الخصوصية
        </p>
        {/* The document on a lit paper card: the text as the app shows it. */}
        <div className="edge-light in-view-fade rounded-[var(--radius-panel)] border border-card-edge bg-card px-5 py-7 sm:p-10 lg:p-12">
          <LegalText text={PRIVACY} />
        </div>

        {/* The way to ask about it, on glass over the brand's light. */}
        <div className="mesh in-view-fade mt-14 rounded-[var(--radius-panel)] p-2 shadow-soft">
          <div className="glass flex items-center gap-4 rounded-[calc(var(--radius-panel)-0.5rem)] px-5 py-4">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12a8.5 8.5 0 0 1-12.3 7.6L3.5 21l1.4-5.2A8.5 8.5 0 1 1 21 12z" />
                <path d="M9.6 9.6a2.4 2.4 0 1 1 3.3 2.2c-.6.3-.9.8-.9 1.4v.3" />
                <path d="M12 16.5h.01" />
              </svg>
            </span>
            <p className="text-sm text-ink-muted">
              عندك سؤال عن هذا المستند؟{" "}
              <Link href="/support" spinner={false} className="link-rule font-semibold text-accent">
                تواصل مع الدعم
              </Link>
              .
            </p>
          </div>
        </div>
      </Container>
    </main>
  );
}
