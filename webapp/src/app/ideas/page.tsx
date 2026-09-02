import type { Metadata } from "next";
import { galleryPhotos } from "@/lib/data/ideas";
import { IdeaTile } from "@/components/IdeaTile";

/** Revalidated, never dynamic: building this sweeps hundreds of contractor
 *  documents, because `projects` is an array inside a user and cannot be
 *  queried on its own. */
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "أفكار وأعمال سابقة",
  description:
    "تصفح صور أعمال منفذة من مقاولين في السعودية — تشطيبات، واجهات، ديكورات ومشاريع بناء.",
  alternates: { canonical: "/ideas" },
};

export default async function IdeasPage() {
  const photos = await galleryPhotos();

  return (
    <main className="mx-auto max-w-4xl px-4 pb-16 pt-8">
      <h1 className="text-2xl font-bold">أفكار وأعمال سابقة</h1>
      <p className="mt-2 leading-relaxed text-ink-muted">
        صور مشاريع نفّذها مقاولون على المنصة. اضغط على أي صورة للوصول إلى منفّذها.
      </p>

      {photos.length === 0 ? (
        <p className="mt-10 text-center text-ink-faint">لا توجد صور بعد</p>
      ) : (
        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((p, i) => (
            <IdeaTile key={p.id} photo={p} index={i} />
          ))}
        </ul>
      )}
    </main>
  );
}
