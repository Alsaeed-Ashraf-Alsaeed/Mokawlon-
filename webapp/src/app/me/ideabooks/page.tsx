// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import Image from "next/image";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myIdeabooks } from "@/lib/data/ideas";
import { MAX_IDEABOOK_ITEMS } from "@/lib/models/idea";
import { shelfCardFromCore, shelfCardFromFirestore, type ShelfCardView } from "@/lib/models/ideabookView";
import { MeShell, Empty } from "@/components/me/MeShell";
import { MyIdeabookActions } from "@/components/me/MyIdeabookActions";
import { NewIdeabook } from "@/components/me/NewIdeabook";
import { safeImageUrl } from "@/lib/safe";
import { Reveal } from "@/components/motion/Reveal";
import { myIdeabooks as shelf } from "../../../../../backend/core/src/ideabooks.ts";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { IDEABOOKS_TITLE } from "@/lib/models/savedList";

export const dynamic = "force-dynamic";

/** The app's word under a book with no photo in it (ideabooks_page.dart `_BookCard`). */
const EMPTY_BOOK = "فارغ";

/** The shelf, and whose it is for the owner's controls; null for nobody signed in. */
type Read = { owner: string; books: ShelfCardView[] } | null;

/** From Firestore, as before. */
async function firebaseShelf(): Promise<Read> {
  const phone = await currentPhone();
  if (!phone) return null;
  return { owner: phone, books: (await myIdeabooks(phone)).map(shelfCardFromFirestore) };
}

/**
 * The same on the new backend (W-4b): the visitor's own books, read in their own transaction (core's myIdeabooks, the
 * API's N1, under the books' row security), most recently touched first. The controls' engine there names no owner.
 */
async function apiShelf(): Promise<Read> {
  const found = await asVisitor((tx) => shelf(tx));
  return found && { owner: "", books: found.value.map(shelfCardFromCore) };
}

export default async function IdeabooksPage() {
  const read = signInFrom(process.env) === "api" ? await apiShelf() : await firebaseShelf();
  if (!read) redirect("/login?next=%2Fme%2Fideabooks");
  const { owner, books } = read;

  return (
    // «دفتر جديد», the app's «+» in the bar of this page (ideabooks_page.dart `_create`): a prompt for the name, the book made empty and at the top
    // of the shelf once the page reads again. The page's own count tells it when the shelf is full. Nothing more is read for it.
    <MeShell title={IDEABOOKS_TITLE} action={<NewIdeabook owner={owner} count={books.length} />}>
      {/* Reads again when the visitor comes back to the tab, as the app's page does (ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
      {books.length === 0 ? (
        <Empty
          // A book is created by saving a photo into it, so the empty state
          // sends you to the gallery — but it now says what to do there, rather
          // than just "browse" and leaving the connection to be guessed.
          text="لم تنشئ أي دفتر بعد. افتح أي صورة في معرض الأفكار واحفظها في دفتر جديد."
          cta={
            <Link href="/ideas" className="btn btn-primary">
              تصفح الأفكار
            </Link>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {books.map((b, i) => {
            const cover = b.cover;
            return (
              <li key={b.id}>
                <Reveal index={i % 6}>
                  {/* The book rises under the pointer (the `translate` property, so
                      it never meets the entrance's transform), its cover eases in
                      under the frame and an arrow comes up in its corner — the
                      gallery tile's motion. The bar under the title is how full
                      the book is, drawn beside the count it repeats. */}
                  <Link
                    href={`/me/ideabooks/${encodeURIComponent(b.id)}`}
                    className="tile group block rounded-[var(--radius-panel)] bg-card transition-[translate,box-shadow,border-color] duration-medium ease-[var(--ease-emphasized)] motion-safe:hover:-translate-y-1"
                  >
                    <div className="relative overflow-hidden">
                      {cover ? (
                        <Image
                          src={safeImageUrl(cover)}
                          alt=""
                          width={480}
                          height={280}
                          className="aspect-[16/9] w-full bg-tint object-cover transition-transform duration-slow ease-[var(--ease-emphasized)] group-hover:scale-[1.05]"
                        />
                      ) : (
                        <div className="mesh grid aspect-[16/9] w-full place-items-center">
                          <span aria-hidden="true" className="grid size-12 place-items-center rounded-2xl bg-white/85 text-accent shadow-raised">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z" />
                              <path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" />
                            </svg>
                          </span>
                        </div>
                      )}
                      <span
                        aria-hidden="true"
                        className="absolute bottom-3 start-3 grid size-9 translate-y-1 place-items-center rounded-full bg-white/90 text-accent opacity-0 shadow-raised transition-[opacity,translate] duration-medium group-hover:translate-y-0 group-hover:opacity-100"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M15 6l-6 6 6 6" />
                        </svg>
                      </span>
                    </div>
                    <div className="p-4">
                      <p className="truncate font-bold">{b.title || "دفتر بدون اسم"}</p>
                      <div className="mt-1.5 flex items-center gap-3">
                        <span aria-hidden="true" className="h-1 flex-1 overflow-hidden rounded-full bg-accent-soft">
                          <span
                            className="block h-full origin-right rounded-full bg-gradient-to-l from-accent to-brand-splash"
                            style={{ transform: `scaleX(${Math.min(1, b.count / MAX_IDEABOOK_ITEMS)})` }}
                          />
                        </span>
                        {/* The app's line under a book, byte for byte (`book.isEmpty ? 'فارغ' : '${book.count} صورة'`, ideabooks_page.dart): «فارغ» for
                            the book «دفتر جديد» has just made, «N صورة» otherwise. The bar beside it is how full the book is. */}
                        <p className="shrink-0 text-sm text-ink-faint tabular-nums">
                          {b.count === 0 ? EMPTY_BOOK : `${b.count} صورة`}
                        </p>
                      </div>
                    </div>
                  </Link>
                  {/* Under the card rather than on it: the card is a link, and
                      a button inside a link is a tap target that swallows the
                      one around it. */}
                  <MyIdeabookActions owner={owner} bookId={b.id} title={b.title} count={b.count} />
                </Reveal>
              </li>
            );
          })}
        </ul>
      )}
    </MeShell>
  );
}
