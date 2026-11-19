// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { currentMe } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { adminDb } from "@/lib/firebase/admin";
import { asString } from "@/lib/models/parse";
import { badgeFrom, gateFrom, GATE_OFF, type NafathGate } from "@/lib/nafath";
import { NafathPanel } from "@/components/me/NafathPanel";
import { NafathAccount } from "@/components/me/nafath/NafathAccount";
import { MeShell } from "@/components/me/MeShell";

/**
 * توثيق الهوية عبر النفاذ الوطني الموحد.
 *
 * On the new backend, the app's «حسابي» since ff096127: the Nafath sheet, straight to the national id, over the
 * account's card (NafathAccount) — no page is left for the provider's. On Firebase, also the page the callback
 * redirects back to, carrying `?nafath=<outcome>` (NafathPanel).
 *
 * The gate is read HERE rather than at app start: it only changes what this
 * page and the property form say, and the overwhelming majority of sessions
 * open neither. One document read, on the two screens that need it; on the new
 * backend, the account's own read (B1), which carries it.
 */
export const dynamic = "force-dynamic";

/** What the panel is drawn from: the badge, the day it was given when the store keeps one, and the gate. */
interface Standing {
  verified: boolean;
  verifiedAt: string;
  gate: NafathGate;
}

async function firebaseStanding(): Promise<Standing | null> {
  const phone = await currentPhone();
  if (!phone) return null;

  const [userSnap, gateSnap] = await Promise.all([
    adminDb().collection("users").doc(phone).get(),
    // Never let an unreadable config decide anything: `gateFrom` answers "off"
    // for every shape it does not recognise, and a throw here would take the
    // page down over a flag that is false today anyway.
    adminDb().doc("config/nafath").get().catch(() => null),
  ]);

  const v = (userSnap.data() ?? {}) as Record<string, unknown>;
  return {
    verified: badgeFrom(v.nafathVerified),
    verifiedAt: asString(v.nafathVerifiedAt),
    gate: gateSnap?.exists ? gateFrom(gateSnap.data()) : GATE_OFF,
  };
}

/**
 * The same on the new backend (W-3d): the account's badge and the gate in one read as the signed-in visitor
 * (`currentMe`, core's readMe — B1 — with the gate core's nafathGate serves, as /me and /me/profile read them). B1 says
 * whether the account holds the badge, not when it was given, so no day is drawn here.
 */
async function apiStanding(): Promise<Standing | null> {
  const found = await currentMe();
  if (!found) return null;
  return { verified: found.me.nafathVerified, verifiedAt: "", gate: found.gate };
}

export default async function NafathPage({
  searchParams,
}: {
  searchParams: Promise<{ nafath?: string }>;
}) {
  const api = signInFrom(process.env) === "api";
  const standing = api ? await apiStanding() : await firebaseStanding();
  if (!standing) redirect("/login?next=%2Fme%2Fnafath");
  const { nafath } = await searchParams;

  return (
    <MeShell
      title="توثيق الهوية عبر النفاذ"
      lede="النفاذ الوطني الموحد هو الوسيلة التي تعتمدها الجهات الحكومية للتحقق من الهوية."
    >
      {api ? (
        <NafathAccount verified={standing.verified} gate={standing.gate} />
      ) : (
        <NafathPanel
          verified={standing.verified}
          verifiedAt={standing.verifiedAt}
          gate={standing.gate}
          // Every word the callback sends, as it sent it: the panel says each refusal, and says nothing for `ok` on either
          // build — the badge says it (NafathPanel). On the new backend T2 sends `ok` before the worker binds the
          // identity (0293's nafath.assert), so there the badge is B1's alone, as the app's API build shows it.
          outcome={nafath}
        />
      )}
    </MeShell>
  );
}
