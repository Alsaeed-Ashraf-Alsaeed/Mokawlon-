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
    <MeShell title="إعلاناتي في السوق" lede="ما تعرضه من مواد ومعدات في سوق المواد.">
      {goods.length === 0 ? (
        <Empty
          text="لم تنشر أي إعلان بعد"
          cta={
            <Link href="/marketplace" className="btn btn-primary">
              تصفح سوق المواد
            </Link>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          {goods.map((g, i) => (
            <GoodCard key={`${g.sellerPhone}:${g.date}`} good={g} index={i} />
          ))}
        </ul>
      )}
    </MeShell>
  );
}
