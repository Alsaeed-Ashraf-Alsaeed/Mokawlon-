// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { adminDb } from "@/lib/firebase/admin";
import { BlockedList } from "@/components/me/BlockedList";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

export default async function BlockedPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fblocked");

  // The same ceiling `blockedSet` (`lib/data/blocked.ts`) applies, for the
  // same reason: a list one account grows without limit must not make that
  // account's own page render expensive. Raw ids, not `blockedSet`'s digit
  // fold — `BlockedList` deletes by document id.
  const snap = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("blocked")
    .limit(500)
    .select()
    .get();

  return (
    <MeShell
      title="الحسابات المحظورة"
      lede="لا تصلك رسائل هذه الحسابات ولا تظهر محادثاتها في صندوق الوارد. صفحاتها العامة تبقى متاحة للجميع كما هي."
    >
      {/* Says what the web actually enforces, and no more. Messages are
          filtered server-side in `myThreads`/`myThread`; the public directory is
          not filtered per reader — see the note in `lib/data/blocked.ts` — so
          promising that their content disappears everywhere would be a promise
          this page cannot keep. The previous copy made exactly that promise
          while nothing enforced any of it. */}
      <BlockedList phone={phone} initial={snap.docs.map((d) => d.id)} />
    </MeShell>
  );
}
