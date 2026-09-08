// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myGoods } from "@/lib/data/me";
import { GoodCard } from "@/components/GoodCard";
import { MeShell, Empty } from "@/components/me/MeShell";
import { MyGoodActions } from "@/components/me/MyGoodActions";

export const dynamic = "force-dynamic";

export default async function MyGoodsPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fgoods");

  const goods = await myGoods(phone);

  return (
    <MeShell
      title="إعلاناتي في السوق"
      lede="ما تعرضه من مواد ومعدات في سوق المواد."
      action={
        <Link href="/me/goods/new" className="btn btn-primary px-5 py-2.5 text-sm">
          إعلان جديد
        </Link>
      }
    >
      {goods.length === 0 ? (
        <Empty
          // Was a link to /marketplace — a browse surface. The one page about
          // your own listings now offers the way to make one.
          text="لم تنشر أي إعلان بعد"
          cta={
            <Link href="/me/goods/new" className="btn btn-primary">
              انشر أول إعلان
            </Link>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          {goods.map((g, i) => (
            // `GoodCard` renders its own `<li>`, so it gets its own list
            // rather than being nested inside this one — the same shape
            // `/me/properties` uses for card-plus-controls.
            <li key={`${g.sellerPhone}:${g.date}`} className="flex flex-col gap-3">
              <ul>
                <GoodCard good={g} index={i} />
              </ul>
              <MyGoodActions phone={phone} good={g} />
            </li>
          ))}
        </ul>
      )}
    </MeShell>
  );
}
