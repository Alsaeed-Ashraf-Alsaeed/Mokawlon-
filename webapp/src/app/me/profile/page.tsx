// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { adminDb } from "@/lib/firebase/admin";
import { NafathBanner, NafathPrompt } from "@/components/me/NafathNotice";
import { GATE_OFF, badgeFrom, gateFrom } from "@/lib/nafath";
import { ProfileEditor } from "@/components/me/ProfileEditor";
import { Empty, MeShell } from "@/components/me/MeShell";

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
      <MeShell title="ملفي">
        <Empty
          text="سجّلت الدخول برقم ليس له حساب بعد."
          cta={
            <Link href="/join" className="btn btn-primary">
              إنشاء حساب
            </Link>
          }
        />
      </MeShell>
    );
  }

  // Plain JSON only: a Firestore Timestamp cannot cross the server/client
  // boundary, and nothing on this form needs one.
  const data = JSON.parse(JSON.stringify(snap.data() ?? {})) as Record<string, unknown>;
  data.phone = phone;

  // النفاذ, here as well as on `/me`, because this is where signing up lands —
  // `SignupForm` sends a new account straight to `/me/profile`, so a prompt
  // that lived only on the hub would never be seen by the people it is most
  // for. The badge is free: the account document was already read above. The
  // gate is one document, and only for an account that has not got the badge.
  const nafathVerified = badgeFrom(snap.data()?.nafathVerified);
  const gateSnap = nafathVerified
    ? null
    : await adminDb().doc("config/nafath").get().catch(() => null);
  const nafathGate = gateSnap?.exists ? gateFrom(gateSnap.data()) : GATE_OFF;

  return (
    <MeShell
      title="ملفي"
      lede="بياناتك كما تظهر للآخرين على المنصة — الاسم، الصورة، المدينة والتخصصات."
    >
      <NafathBanner verified={nafathVerified} gate={nafathGate} />
      <NafathPrompt phone={phone} verified={nafathVerified} gate={nafathGate} />
      <ProfileEditor initial={data} />
    </MeShell>
  );
}
