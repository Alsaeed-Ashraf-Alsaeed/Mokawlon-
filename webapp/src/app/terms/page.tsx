import type { Metadata } from "next";
import { TERMS } from "@/lib/generated/legal";
import { LegalText } from "@/components/LegalText";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "الشروط والأحكام",
  description: "اتفاقية استخدام منصة مقاولون.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <h1 className="text-2xl font-bold">الشروط والأحكام</h1>
      <LegalText text={TERMS} />
    </main>
  );
}
