// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { galleryTiles } from "@/lib/data/ideaSurfaces";
import { IdeaTile } from "@/components/IdeaTile";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { EmptyState } from "@/components/layout/EmptyState";
import { CtaBand } from "@/components/layout/CtaBand";
import { Magnetic } from "@/components/ui/Magnetic";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

/** Revalidated, never dynamic: on Firestore building this sweeps hundreds of
 *  contractor documents, because `projects` is an array inside a user and cannot
 *  be queried on its own. On Postgres it is one indexed page of C7 (10). */
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "أفكار وأعمال سابقة",
  description:
    "تصفح صور أعمال منفذة من مقاولين في السعودية — تشطيبات، واجهات، ديكورات ومشاريع بناء.",
  alternates: { canonical: "/ideas" },
};

/**
 * The gallery.
 *
 * A gallery is the one page on the site where the content should run wider
 * than the text measure, and it was the narrowest: `max-w-4xl`, four columns
 * at most, which put 200px squares on a desktop. At `wide` with five columns
 * the tiles are large enough to actually judge a finish by, which is the only
 * reason anyone opens this page.
 */
export default async function IdeasPage() {
  const photos = await galleryTiles();

  return (
    <main>
      {/* Reads again when the visitor comes back to the tab, as the app's page does (ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
      <PageHero
        width="wide"
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "أفكار وأعمال" }]}
        eyebrow="المعرض"
        title="أفكار وأعمال سابقة"
        lede="صور مشاريع نفّذها مقاولون على المنصة — تشطيبات وواجهات وديكورات ومشاريع بناء. اضغط أي صورة للوصول إلى منفّذها."
        meta={
          photos.length > 0 ? (
            <span className="glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-semibold text-accent">
              <span className="tabular-nums">{photos.length}</span> صورة
            </span>
          ) : undefined
        }
        action={
          <Magnetic>
            <Link href="/request-quote" className="btn btn-primary">
              اطلب عملاً مشابهاً
            </Link>
          </Magnetic>
        }
      />

      <Container width="wide" className="pb-[var(--section-y)] pt-11">
        {photos.length === 0 ? (
          <EmptyState
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <circle cx="8.5" cy="9.5" r="1.6" />
                <path d="m4 17 5-5 4.5 4.5L16.5 14l3.5 3.5" />
              </svg>
            }
            title="لا توجد صور بعد"
            hint="المعرض يمتلئ بأعمال المقاولين المسجّلين — تصفح الدليل في الأثناء."
            action={
              <Link href="/contractors" className="btn btn-primary">
                تصفح المقاولين
              </Link>
            }
          />
        ) : (
          <ul className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {photos.map((p, i) => (
              <IdeaTile key={p.href} photo={p} index={i} />
            ))}
          </ul>
        )}
      </Container>

      <CtaBand
        eyebrow="أعجبك عمل؟"
        title="نفّذ مثله في مشروعك"
        body="اشرح ما تريده — وأرفق صورة للتصميم المطلوب — ويصلك عروض أسعار من مقاولين ينفّذون هذا النوع من الأعمال."
        primary={{ href: "/request-quote", label: "اطلب عروض أسعار" }}
        secondary={{ href: "/trades", label: "تصفح التخصصات" }}
      />
    </main>
  );
}
