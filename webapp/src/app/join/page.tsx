// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import type { Metadata } from "next";
import { SignupForm } from "@/components/auth/SignupForm";
import { AuthShell } from "@/components/auth/AuthShell";

export const metadata: Metadata = {
  title: "إنشاء حساب",
  robots: { index: false, follow: true },
};

export default function JoinPage() {
  return (
    <main>
      <AuthShell
        title="أنشئ حسابك في مقاولون"
        lede="سجّل كصاحب عقار أو مشروع لتنشر إعلانك وتطلب عروض الأسعار، أو كمقاول لتستقبل المشاريع في تخصصك ومدينتك."
        points={[
          {
            t: "انشر عقارك مجاناً",
            d: "إعلان مرخّص يظهر في التطبيق والموقع معاً، ويصلك المهتمون مباشرة.",
          },
          {
            t: "اطلب عروض أسعار",
            d: "اشرح مشروعك مرة واحدة، وتصلك عروض من مقاولين في مدينتك دون عمولة.",
          },
          {
            t: "حسابك واحد",
            d: "نفس الإعلانات ونفس المحادثات على الجوال وعلى المتصفح.",
          },
        ]}
        footer={
          <p className="text-sm text-ink-muted">
            لديك حساب بالفعل؟{" "}
            <Link href="/login" spinner={false} className="link-rule font-semibold text-accent">
              تسجيل الدخول
            </Link>
          </p>
        }
      >
        <SignupForm />
      </AuthShell>
    </main>
  );
}
