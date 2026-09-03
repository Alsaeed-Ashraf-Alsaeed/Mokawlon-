import { redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { adminDb } from "@/lib/firebase/admin";
import { ProfileEditor } from "@/components/me/ProfileEditor";

/**
 * Your own profile.
 *
 * The document is read on the server (so the form arrives filled, with no
 * loading flash) and written from the client (so `firestore.rules` enforces
 * ownership rather than application code). Read-with-admin, write-with-client
 * is the right split here precisely because the rules make `users/{phone}`
 * world-readable but owner-only writable.
 */
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fprofile");

  const snap = await adminDb().collection("users").doc(phone).get();

  if (!snap.exists) {
    return (
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-10 text-center">
        <h1 className="text-xl font-bold">لا يوجد حساب على هذا الرقم</h1>
        <p className="mt-2 text-ink-muted">
          سجّلت الدخول برقم ليس له حساب بعد.
        </p>
        <Link href="/join" className="mt-5 inline-block rounded-card bg-accent px-5 py-2.5 font-semibold text-white">
          إنشاء حساب
        </Link>
      </main>
    );
  }

  // Plain JSON only: a Firestore Timestamp cannot cross the server/client
  // boundary, and nothing on this form needs one.
  const data = JSON.parse(JSON.stringify(snap.data() ?? {})) as Record<string, unknown>;
  data.phone = phone;

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-8">
      <nav aria-label="مسار" className="text-sm text-ink-faint">
        <Link href="/me" className="hover:text-accent">حسابي</Link>
        <span className="mx-1.5">/</span>
        <span className="text-ink-muted">ملفي</span>
      </nav>
      <h1 className="mt-2 text-2xl font-bold">ملفي</h1>
      <ProfileEditor initial={data} />
    </main>
  );
}
