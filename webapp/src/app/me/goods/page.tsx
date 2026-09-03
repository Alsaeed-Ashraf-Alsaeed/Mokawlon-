import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myGoods } from "@/lib/data/me";
import { GoodCard } from "@/components/GoodCard";
import { MeShell, Empty } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

export default async function MyGoodsPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fgoods");

  const goods = await myGoods(phone);

  return (
    <MeShell title="إعلاناتي">
      {goods.length === 0 ? (
        <Empty
          text="لم تنشر أي إعلان بعد"
          cta={
            <Link href="/marketplace" className="text-accent">
              تصفح سوق المواد
            </Link>
          }
        />
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {goods.map((g, i) => (
            <GoodCard key={`${g.sellerPhone}:${g.date}`} good={g} index={i} />
          ))}
        </ul>
      )}
    </MeShell>
  );
}
