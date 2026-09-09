// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import Image from "next/image";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myIdeabooks } from "@/lib/data/ideas";
import { coverUrl, MAX_IDEABOOK_ITEMS } from "@/lib/models/idea";
import { MeShell, Empty } from "@/components/me/MeShell";
import { MyIdeabookActions } from "@/components/me/MyIdeabookActions";
import { safeImageUrl } from "@/lib/safe";
import { Reveal } from "@/components/motion/Reveal";

export const dynamic = "force-dynamic";

export default async function IdeabooksPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fideabooks");

  const books = await myIdeabooks(phone);

  return (
    <MeShell title="دفاتر الأفكار">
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
            const cover = coverUrl(b);
            return (
              <li key={b.id}>
                <Reveal index={i % 6}>
                  <Link
                    href={`/me/ideabooks/${encodeURIComponent(b.id)}`}
                    className="card lift block overflow-hidden"
                  >
                    {cover ? (
                      <Image
                        src={safeImageUrl(cover)}
                        alt=""
                        width={480}
                        height={280}
                        className="aspect-[16/9] w-full bg-tint object-cover"
                      />
                    ) : (
                      <div className="aspect-[16/9] w-full bg-tint" />
                    )}
                    <div className="p-4">
                      <p className="truncate font-bold">{b.title || "دفتر بدون اسم"}</p>
                      <p className="mt-0.5 text-sm text-ink-faint tabular-nums">
                        {b.items.length} / {MAX_IDEABOOK_ITEMS}
                      </p>
                    </div>
                  </Link>
                  {/* Under the card rather than on it: the card is a link, and
                      a button inside a link is a tap target that swallows the
                      one around it. */}
                  <MyIdeabookActions phone={phone} book={b} />
                </Reveal>
              </li>
            );
          })}
        </ul>
      )}
    </MeShell>
  );
}
