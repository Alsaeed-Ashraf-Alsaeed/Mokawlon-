// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound, redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { getIdeabook } from "@/lib/data/ideas";
import { IdeaTile } from "@/components/IdeaTile";
import { tileFromIdea } from "@/lib/models/ideaView";
import { MeShell, Empty } from "@/components/me/MeShell";
import { MyIdeabookActions } from "@/components/me/MyIdeabookActions";
import { decodeSegment } from "@/lib/safe";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export default async function IdeabookPage({ params }: Params) {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fideabooks");

  // Scoped to the signed-in user, never to a phone from the URL: the id in the
  // path names a book *within* this account, so another user's book is not
  // addressable here at all.
  const book = await getIdeabook(phone, decodeSegment((await params).id));
  if (!book) notFound();

  return (
    <MeShell title={book.title || "دفتر أفكار"}>
      {/* Rename and delete, which the app has carried in this screen's
          overflow menu since it shipped and the site had nowhere at all. */}
      <MyIdeabookActions phone={phone} book={book} compact />

      {book.items.length === 0 ? (
        <Empty
          text="هذا الدفتر فارغ"
          cta={
            <Link href="/ideas" className="text-accent">
              تصفح الأفكار
            </Link>
          }
        />
      ) : (
        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {book.items.map((item, i) => (
            // `group` and `relative` are the tile's, so the remove button can
            // sit on the photo and appear on hover or focus rather than
            // occupying a row of its own under every image.
            <li key={item.id} className="group relative">
              <ul>
                <IdeaTile photo={tileFromIdea(item.photo)} index={i} />
              </ul>
              <MyIdeabookActions
                phone={phone}
                book={book}
                removePhotoId={item.id}
              />
            </li>
          ))}
        </ul>
      )}
    </MeShell>
  );
}
