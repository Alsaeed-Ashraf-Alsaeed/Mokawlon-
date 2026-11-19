// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { AppStoreBadges } from "@/components/AppStoreBadges";
import { Magnetic } from "@/components/ui/Magnetic";
import { TiltCard } from "@/components/ui/TiltCard";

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

/** One support topic. A card with an icon plate, not a bordered rectangle:
 *  this page is what App Store Connect's "Support URL" points at, and a
 *  reviewer landing on a column of grey boxes learns nothing about whether the
 *  support is real. The wrapper is what arrives as the grid's wave; the tile
 *  inside answers a mouse, so the two transforms never fight. */
function Row({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <TiltCard max={3} className="tile group h-full bg-card">
        <section className="p-7">
          <span
            aria-hidden="true"
            className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent shadow-[0_0_0_6px_color-mix(in_srgb,var(--color-accent-soft)_50%,transparent)] transition-colors duration-medium group-hover:bg-accent group-hover:text-white"
          >
            {icon}
          </span>
          <h2 className="mt-5 text-h3 font-bold">{title}</h2>
          <div className="mt-3 leading-relaxed text-ink-muted">{children}</div>
        </section>
      </TiltCard>
    </div>
  );
}

export default function SupportPage() {
  return (
    <main>
      <PageHero
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "الدعم" }]}
        eyebrow="نحن هنا"
        title="الدعم والمساعدة"
        lede="فريق مقاولون متاح للرد على استفساراتك. نرد عادةً خلال يوم عمل واحد، والبلاغات عن المحتوى تُراجَع خلال 24 ساعة. أما الشكاوى الرسمية فتُقدَّم عبر نموذج الشكاوى ليصدر لها رقم قيد وتُعالَج وفق الإجراءات المعلنة."
        action={
          <Magnetic>
            <a
              href={`https://wa.me/${SUPPORT_PHONE.replace("+", "")}`}
              rel="noreferrer"
              className="btn btn-primary"
            >
              راسلنا على واتساب
            </a>
          </Magnetic>
        }
      />

      <Container className="pb-[var(--section-y)] pt-11">
        {/* The contact block leads, on the dark ground, because it is the only
            thing on this page somebody in trouble is looking for. */}
        <div className="mesh-deep grain in-view-scale relative grid gap-8 overflow-hidden rounded-[var(--radius-hero)] p-8 shadow-overlay sm:p-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:p-12">
          <div aria-hidden="true" className="dot-grid absolute inset-0 -z-10 opacity-40" />
          <div>
            <p className="eyebrow mb-3 text-tint before:hidden">
              {/* A live mark in place of the eyebrow's rule: somebody answers this number. */}
              <span aria-hidden="true" className="relative grid size-2.5 place-items-center">
                <span className="absolute inset-0 rounded-full bg-tint motion-safe:animate-ping" />
                <span className="relative size-2.5 rounded-full bg-tint" />
              </span>
              التواصل المباشر
            </p>
            <a
              href={`tel:${SUPPORT_PHONE}`}
              dir="ltr"
              className="block text-end text-h2 font-extrabold tracking-tight text-white transition-colors hover:text-tint sm:text-h1"
            >
              {SUPPORT_PHONE_DISPLAY}
            </a>
            <p className="mt-3 text-white/60">
              هاتف وواتساب · الأحد إلى الخميس، 9 صباحاً – 6 مساءً بتوقيت
              السعودية.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 lg:justify-end">
            <Magnetic>
              <a
                href={`https://wa.me/${SUPPORT_PHONE.replace("+", "")}`}
                rel="noreferrer"
                className="btn bg-white text-accent-strong shadow-glow hover:bg-tint"
              >
                واتساب
              </a>
            </Magnetic>
            <Magnetic>
              <a
                href={`tel:${SUPPORT_PHONE}`}
                className="btn glass-deep text-white hover:border-white/50"
              >
                اتصال
              </a>
            </Magnetic>
          </div>
        </div>

        {/* Complaints, above the support cards and visually apart from them.
            A formal complaint and a support question are not the same thing —
            one is answered, the other is *registered*, with a case number, a
            date and a published procedure — and this page previously offered
            only the second. See webapp/src/app/complaints/page.tsx. */}
        <div className="tile mesh in-view-scale mt-8 p-8 sm:p-10">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="max-w-2xl">
              <p className="eyebrow mb-3">سجل الشكاوى</p>
              <h2 className="text-h2 font-extrabold">هل تريد تقديم شكوى رسمية؟</h2>
              <p className="mt-3 leading-relaxed text-ink-muted">
                الشكوى الرسمية تُقيَّد في سجل الشكاوى ويصدر لها رقم قيد وتاريخ
                قيد فور إرسالها، وتُعالَج وفق إجراءات ومدد معلنة، ويمكنك متابعة
                حالتها في أي وقت. لا يلزم أن يكون لديك حساب.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/complaints" spinner={false} className="btn btn-primary">
                تقديم شكوى
              </Link>
              <Link href="/complaints/track" spinner={false} className="btn btn-quiet">
                متابعة شكوى
              </Link>
            </div>
          </div>
        </div>

        <div className="reveal-stagger mt-8 grid gap-6 md:grid-cols-2">
          <Row
            title="الإبلاغ عن محتوى أو حساب"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 8.5v5" />
                <path d="M12 17h.01" />
                <path d="M10.3 3.9 2.6 17.4A2 2 0 0 0 4.3 20.4h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
              </svg>
            }
          >
            <p>
              داخل التطبيق، اضغط زر (⋮) أعلى أي ملف مقاول أو محادثة أو إعلان أو
              طلب مشروع أو صورة في معرض الأفكار، ثم اختر «الإبلاغ عن…».
              تُراجَع البلاغات خلال 24 ساعة، ويُحذف المحتوى المخالف ويُوقف
              الحساب المسؤول عنه. يمكنك أيضاً حظر أي حساب من القائمة نفسها.
            </p>
          </Row>

          <Row
            title="حذف الحساب"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7h16" />
                <path d="M9.5 7V5.2A1.2 1.2 0 0 1 10.7 4h2.6a1.2 1.2 0 0 1 1.2 1.2V7" />
                <path d="M6.5 7l.9 12.1A2 2 0 0 0 9.4 21h5.2a2 2 0 0 0 2-1.9L17.5 7" />
              </svg>
            }
          >
            <p>
              من التطبيق: حسابي ← «حذف الحساب» ← تأكيد. يُحذف الحساب وجميع
              بياناته نهائياً دون الحاجة إلى مراسلتنا. إن تعذّر ذلك، اتصل بنا
              على الرقم أعلاه.
            </p>
          </Row>

          <Row
            title="مشكلة في تسجيل الدخول"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="10" width="16" height="11" rx="2.5" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3" />
              </svg>
            }
          >
            <p>
              يصل رمز التحقق عبر واتساب افتراضياً. إن لم يكن لديك واتساب، اضغط
              «أو عبر رسالة نصية» أسفل الاختيار ليصلك الرمز في رسالة نصية
              عادية. الرمز صالح لفترة قصيرة — إن انتهت صلاحيته اضغط «إعادة
              إرسال الرمز».
            </p>
          </Row>

          <Row
            title="مستندات ومساعدة"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 3.5h7l4.5 4.5v12.5a1.5 1.5 0 0 1-1.5 1.5H7a1.5 1.5 0 0 1-1.5-1.5V5a1.5 1.5 0 0 1 1.5-1.5z" />
                <path d="M14 3.5V8h4.5" />
              </svg>
            }
          >
            <ul className="space-y-2">
              <li>
                <Link href="/complaints" spinner={false} className="link-rule font-semibold text-accent">
                  تقديم شكوى ومتابعتها
                </Link>
              </li>
              <li>
                <Link href="/privacy" spinner={false} className="link-rule font-semibold text-accent">
                  سياسة الخصوصية
                </Link>
              </li>
              <li>
                <Link href="/terms" spinner={false} className="link-rule font-semibold text-accent">
                  الشروط والأحكام
                </Link>
              </li>
              <li>
                <Link href="/" spinner={false} className="link-rule font-semibold text-accent">
                  الصفحة الرئيسية
                </Link>
              </li>
            </ul>
          </Row>
        </div>

        <div className="glass in-view mt-12 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-[var(--radius-panel)] px-6 py-5 sm:px-8">
          <p className="text-sm font-bold text-ink-faint">حمّل التطبيق</p>
          <AppStoreBadges />
        </div>
      </Container>
    </main>
  );
}
