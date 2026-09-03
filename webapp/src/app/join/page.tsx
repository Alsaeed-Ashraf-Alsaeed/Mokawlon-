import { AppLink as Link } from "@/components/nav/AppLink";
import type { Metadata } from "next";
import { SignupForm } from "@/components/auth/SignupForm";

export const metadata: Metadata = {
  title: "إنشاء حساب",
  robots: { index: false, follow: true },
};

export default function JoinPage() {
  return (
    <main className="mx-auto max-w-md px-4 pb-16 pt-10">
      <h1 className="text-2xl font-bold">إنشاء حساب</h1>
      <p className="mt-2 leading-relaxed text-ink-muted">
        سجّل كصاحب مشروع لطلب عروض الأسعار، أو كمقاول لاستقبال المشاريع.
      </p>
      <div className="card mt-6 p-5">
        <SignupForm />
      </div>
      <p className="mt-6 text-center text-sm text-ink-muted">
        لديك حساب بالفعل؟{" "}
        <Link href="/login" className="text-accent">
          تسجيل الدخول
        </Link>
      </p>
    </main>
  );
}
