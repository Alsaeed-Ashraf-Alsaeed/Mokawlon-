// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { adminDb } from "@/lib/firebase/admin";
import { blockedAccounts } from "../../../../../backend/core/src/social.ts";
import { BlockedList } from "@/components/me/BlockedList";
import { blockedLabel, type BlockedRow } from "@/components/me/blockedEngine";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

/** The block list, from whichever sign-in this build runs: the rows, and the number Firebase's write needs. */
interface Blocked {
  owner: string;
  rows: BlockedRow[];
}

async function firebaseBlocked(): Promise<Blocked | null> {
  const phone = await currentPhone();
  if (!phone) return null;

  // The same ceiling `blockedSet` (`lib/data/blocked.ts`) applies, for the
  // same reason: a list one account grows without limit must not make that
  // account's own page render expensive. Raw ids, not `blockedSet`'s digit
  // fold — the list deletes by document id.
  const snap = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("blocked")
    .limit(500)
    .select()
    .get();
  return { owner: phone, rows: snap.docs.map((d) => ({ id: d.id, label: d.id, ltr: true })) };
}

/**
 * The same on the new backend (W-2e): whom the visitor blocked, newest first, read as the signed-in visitor (core's
 * blockedAccounts, the API's M1). Each row is the account's id and the name the visitor may read by accounts_read (0190,
 * as 0212 and 0214 altered it) — the
 * directory, or a tie: a conversation, an engagement, an application or request, a review — «حساب» where they may read
 * none: M1 answers no number, and the list hands the client nothing else. A block made from an advert's or a request's
 * page shows that content's title where no name may be read (blockedLabel; 0354).
 */
async function apiBlocked(): Promise<Blocked | null> {
  const found = await asVisitor(blockedAccounts);
  if (!found) return null;
  return { owner: "", rows: found.value.map((b) => ({ id: b.id, label: blockedLabel(b.name, b.via), ltr: false })) };
}

export default async function BlockedPage() {
  const blocked = signInFrom(process.env) === "api" ? await apiBlocked() : await firebaseBlocked();
  if (!blocked) redirect("/login?next=%2Fme%2Fblocked");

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
      <BlockedList owner={blocked.owner} initial={blocked.rows} />
    </MeShell>
  );
}
