import type { Metadata } from "next";
import Link from "next/link";

/// The page App Store Connect's "Support URL" points at.
///
/// Guideline 1.2 requires published developer contact information, and until
/// now this project had none anywhere a user could reach — not on the site, not
/// on the privacy page, not on terms. An empty or dead Support URL is its own
/// rejection, independent of anything in the app.
///
/// Static on purpose: it must render even if Firestore, the OTP functions or
/// the review team's network are having a bad day.
export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "الدعم والمساعدة",
  description:
    "تواصل مع فريق دعم منصة مقاولون: الهاتف، واتساب، الإبلاغ عن محتوى، وحذف الحساب.",
  alternates: { canonical: "/support" },
};

const SUPPORT_PHONE = "+966559020008";
const SUPPORT_PHONE_DISPLAY = "‎+966 55 902 0008";

function Row({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-neutral-200 p-4">
      <h2 className="text-base font-bold text-neutral-900">{title}</h2>
      <div className="mt-2 text-sm leading-7 text-neutral-700">{children}</div>
    </section>
  );
}

export default function SupportPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8" dir="rtl">
      <h1 className="text-2xl font-bold">الدعم والمساعدة</h1>
      <p className="mt-2 text-sm leading-7 text-neutral-600">
        فريق مقاولون متاح للرد على استفساراتك وشكاواك. نرد عادةً خلال يوم عمل
        واحد، والبلاغات عن المحتوى تُراجَع خلال 24 ساعة.
      </p>

      <div className="mt-6 grid gap-4">
        <Row title="التواصل المباشر">
          <p>
            الهاتف وواتساب:{" "}
            <a className="font-bold underline" href={`tel:${SUPPORT_PHONE}`}>
              {SUPPORT_PHONE_DISPLAY}
            </a>
          </p>
          <p className="mt-1">
            <a
              className="underline"
              href={`https://wa.me/${SUPPORT_PHONE.replace("+", "")}`}
              rel="noreferrer"
            >
              مراسلتنا على واتساب
            </a>
          </p>
          <p className="mt-1 text-neutral-500">
            أوقات العمل: الأحد إلى الخميس، 9 صباحاً – 6 مساءً بتوقيت السعودية.
          </p>
        </Row>

        <Row title="الإبلاغ عن محتوى أو حساب">
          <p>
            داخل التطبيق، اضغط زر (⋮) أعلى أي ملف مقاول أو محادثة أو إعلان أو
            طلب مشروع أو صورة في معرض الأفكار، ثم اختر «الإبلاغ عن…». تُراجَع
            البلاغات خلال 24 ساعة، ويُحذف المحتوى المخالف ويُوقف الحساب
            المسؤول عنه. يمكنك أيضاً حظر أي حساب من القائمة نفسها.
          </p>
        </Row>

        <Row title="حذف الحساب">
          <p>
            من التطبيق: حسابي ← «حذف الحساب» ← تأكيد. يُحذف الحساب وجميع بياناته
            نهائياً دون الحاجة إلى مراسلتنا. إن تعذّر ذلك، اتصل بنا على الرقم
            أعلاه.
          </p>
        </Row>

        <Row title="مشكلة في تسجيل الدخول">
          <p>
            يصل رمز التحقق عبر واتساب افتراضياً. إن لم يكن لديك واتساب، اضغط
            «أو عبر رسالة نصية» أسفل الاختيار ليصلك الرمز في رسالة نصية عادية.
            الرمز صالح لفترة قصيرة — إن انتهت صلاحيته اضغط «إعادة إرسال الرمز».
          </p>
        </Row>

        <Row title="روابط">
          <p className="flex flex-wrap gap-4">
            <Link className="underline" href="/privacy">
              سياسة الخصوصية
            </Link>
            <Link className="underline" href="/terms">
              الشروط والأحكام
            </Link>
            <Link className="underline" href="/">
              الصفحة الرئيسية
            </Link>
          </p>
        </Row>
      </div>
    </main>
  );
}
