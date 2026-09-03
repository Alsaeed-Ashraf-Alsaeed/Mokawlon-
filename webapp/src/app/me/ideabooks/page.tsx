import { AppLink as Link } from "@/components/nav/AppLink";
import Image from "next/image";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myIdeabooks } from "@/lib/data/ideas";
import { coverUrl, MAX_IDEABOOK_ITEMS } from "@/lib/models/idea";
import { MeShell, Empty } from "@/components/me/MeShell";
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
          text="لم تنشئ أي دفتر بعد"
          cta={
            <Link href="/ideas" className="text-accent">
              تصفح الأفكار واحفظ ما يعجبك
            </Link>
          }
        />
      ) : (
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {books.map((b, i) => {
            const cover = coverUrl(b);
            return (
              <li key={b.id}>
                <Reveal index={i % 6}>
                  <Link
                    href={`/me/ideabooks/${encodeURIComponent(b.id)}`}
                    className="card block overflow-hidden transition-shadow duration-fast hover:shadow-md"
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
                    <div className="p-3">
                      <p className="truncate font-semibold">{b.title || "دفتر بدون اسم"}</p>
                      <p className="mt-0.5 text-sm text-ink-faint tabular-nums">
                        {b.items.length} / {MAX_IDEABOOK_ITEMS}
                      </p>
                    </div>
                  </Link>
                </Reveal>
              </li>
            );
          })}
        </ul>
      )}
    </MeShell>
  );
}
