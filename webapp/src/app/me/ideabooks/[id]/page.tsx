// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound, redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { getIdeabook } from "@/lib/data/ideas";
import { IdeaTile } from "@/components/IdeaTile";
import { bookFromCore, bookFromFirestore, type BookView } from "@/lib/models/ideabookView";
import { MeShell, Empty } from "@/components/me/MeShell";
import { MyIdeabookActions } from "@/components/me/MyIdeabookActions";
import { RequestFromBook } from "@/components/requests/RequestLikeThis";
import { decodeSegment } from "@/lib/safe";
import { ideabook } from "../../../../../../backend/core/src/ideabooks.ts";
import { UUID_PATTERN } from "../../../../../../backend/core/src/ids.ts";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** A book's id as the new backend takes one (core's UUID_PATTERN): anything else is no book, not a query. */
const AN_ID = new RegExp(UUID_PATTERN);

/** The book, whose it is for the owner's controls; `signed-out`, or null for no such book of mine. */
type Read = { owner: string; book: BookView } | "signed-out" | null;

// Scoped to the signed-in user, never to a phone from the URL: the id in the path names a book *within* this account,
// so another user's book is not addressable here at all — on Firestore by the path, on the new backend by the books'
// row security (core's ideabook, the API's N2).
async function firebaseBook(id: string): Promise<Read> {
  const phone = await currentPhone();
  if (!phone) return "signed-out";
  const book = await getIdeabook(phone, decodeSegment(id));
  return book && { owner: phone, book: bookFromFirestore(book) };
}

async function apiBook(id: string): Promise<Read> {
  const found = await asVisitor((tx) => (AN_ID.test(id) ? ideabook(tx, id) : Promise.resolve(null)));
  if (!found) return "signed-out";
  return found.value && { owner: "", book: bookFromCore(found.value) };
}

export default async function IdeabookPage({ params }: Params) {
  const id = (await params).id;
  const read = signInFrom(process.env) === "api" ? await apiBook(id) : await firebaseBook(id);
  if (read === "signed-out") redirect("/login?next=%2Fme%2Fideabooks");
  if (!read) notFound();
  const { owner, book } = read;

  return (
    <MeShell title={book.title || "دفتر أفكار"}>
      {/* Reads again when the visitor comes back to the tab, as the app's page does (ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
      {/* Rename and delete, which the app has carried in this screen's
          overflow menu since it shipped and the site had nowhere at all. */}
      <MyIdeabookActions owner={owner} bookId={book.id} title={book.title} count={book.photos.length} compact />

      {book.photos.length === 0 ? (
        <Empty
          text="هذا الدفتر فارغ"
          cta={
            <Link href="/ideas" className="text-accent">
              تصفح الأفكار
            </Link>
          }
        />
      ) : (
        // The gallery's tiles, a wave of them, with the gallery's breathing room
        // from a tablet up; each tile carries its own entrance and hover.
        <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:gap-6">
          {book.photos.map((item, i) => (
            // `group` and `relative` are the tile's, so the remove button can
            // sit on the photo and appear on hover or focus rather than
            // occupying a row of its own under every image.
            <li key={item.key} className="group relative">
              <ul>
                <IdeaTile photo={item.tile} index={i} />
              </ul>
              <MyIdeabookActions
                owner={owner}
                bookId={book.id}
                title={book.title}
                count={book.photos.length}
                removeKey={item.key}
              />
            </li>
          ))}
        </ul>
      )}
      <RequestFromBook bookId={book.id} images={book.photos.map((p) => p.tile.imageUrl)} />
    </MeShell>
  );
}
