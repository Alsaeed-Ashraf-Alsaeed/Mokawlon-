// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { currentMe } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { adminDb } from "@/lib/firebase/admin";
import { NafathBanner, NafathPrompt } from "@/components/me/NafathNotice";
import { GATE_OFF, badgeFrom, gateFrom, type NafathGate } from "@/lib/nafath";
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

/** What the profile shows, from whichever sign-in this build runs. */
interface Profile {
  /** The account in the shape the editor reads (`userFromJson`): Firebase's `users` document, or the same fields. */
  data: Record<string, unknown>;
  phone: string;
  nafathVerified: boolean;
  nafathGate: NafathGate;
  /** The new backend's contractor, whose «أعمالي السابقة» (/me/portfolio, B4/B5) the page links to. */
  portfolio?: boolean;
}

async function firebaseProfile(): Promise<Profile | "no-account" | null> {
  const phone = await currentPhone();
  if (!phone) return null;

  const snap = await adminDb().collection("users").doc(phone).get();
  if (!snap.exists) return "no-account";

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
  return {
    data,
    phone,
    nafathVerified,
    nafathGate: gateSnap?.exists ? gateFrom(gateSnap.data()) : GATE_OFF,
  };
}

/**
 * The same on the new backend (W-2b): the account and the نفاذ gate in one read as the signed-in visitor
 * (`currentMe`, core's readMe), handed to the editor as the fields it reads. A contractor is an account with a
 * contractor profile, which is also what B2 asks before it takes the contractor's fields. The company's
 * commercial registration is not in the account's view, so the name's label is «الاسم» here.
 */
async function apiProfile(): Promise<Profile | null> {
  const found = await currentMe();
  if (!found) return null;
  const { me, gate } = found;
  const data: Record<string, unknown> = {
    phone: me.phone ?? "",
    name: me.name,
    location: me.city?.name ?? "",
    aboutMe: me.aboutMe,
    imageUrl: me.imageUrl,
    wasCustomer: me.contractor === null,
    hourlyRate: me.contractor?.hourlyRateText ?? "",
    isAvailable: me.contractor?.isAvailable ?? true,
    services: me.contractor?.trades.map((t) => t.label) ?? [],
    // What the rename warning reads (W-2's parity): a verified account is told a rename takes the badge away.
    verificationStatus: me.verificationStatus,
  };
  return { data, phone: me.phone ?? "", nafathVerified: me.nafathVerified, nafathGate: gate, portfolio: me.contractor !== null };
}

export default async function ProfilePage() {
  const profile = signInFrom(process.env) === "api" ? await apiProfile() : await firebaseProfile();
  if (!profile) redirect("/login?next=%2Fme%2Fprofile");

  if (profile === "no-account") {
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

  const { data, phone, nafathVerified, nafathGate, portfolio } = profile;
  // The new backend un-verifies an account on a rename (0110, Decision Y), and the editor says so first.
  const renameUnverifies = signInFrom(process.env) === "api";

  return (
    <MeShell
      title="ملفي"
      lede="بياناتك كما تظهر للآخرين على المنصة — الاسم، الصورة، المدينة والتخصصات."
    >
      <NafathBanner verified={nafathVerified} gate={nafathGate} />
      <NafathPrompt phone={phone} verified={nafathVerified} gate={nafathGate} />
      <ProfileEditor initial={data} renameUnverifies={renameUnverifies} />
      {/* The app's tile «أعمالي و مشاريعي السابقة» under «خدماتي و أعمالي» (profile_page.dart), a contractor's only. */}
      {portfolio && (
        <Link href="/me/portfolio" className="panel lift mt-6 flex items-center justify-between gap-4 p-5">
          <span className="font-bold">أعمالي و مشاريعي السابقة</span>
          <span aria-hidden className="text-ink-faint">←</span>
        </Link>
      )}
    </MeShell>
  );
}
