import type { Metadata } from "next";
import { PRIVACY } from "@/lib/generated/legal";
import { LegalText } from "@/components/LegalText";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description: "البيانات التي تجمعها منصة مقاولون، وسبب جمعها، وكيف يمكنك حذفها.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <h1 className="text-2xl font-bold">سياسة الخصوصية</h1>
      <LegalText text={PRIVACY} />
    </main>
  );
}
