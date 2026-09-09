// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { adminDb } from "@/lib/firebase/admin";
import { asString } from "@/lib/models/parse";
import { badgeFrom, gateFrom, GATE_OFF } from "@/lib/nafath";
import { NafathPanel } from "@/components/me/NafathPanel";
import { MeShell } from "@/components/me/MeShell";

/**
 * توثيق الهوية عبر النفاذ الوطني الموحد.
 *
 * Also the page the callback redirects back to, carrying `?nafath=<outcome>`.
 *
 * The gate is read HERE rather than at app start: it only changes what this
 * page and the property form say, and the overwhelming majority of sessions
 * open neither. One document read, on the two screens that need it.
 */
export const dynamic = "force-dynamic";

export default async function NafathPage({
  searchParams,
}: {
  searchParams: Promise<{ nafath?: string }>;
}) {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fnafath");

  const [userSnap, gateSnap] = await Promise.all([
    adminDb().collection("users").doc(phone).get(),
    // Never let an unreadable config decide anything: `gateFrom` answers "off"
    // for every shape it does not recognise, and a throw here would take the
    // page down over a flag that is false today anyway.
    adminDb().doc("config/nafath").get().catch(() => null),
  ]);

  const v = (userSnap.data() ?? {}) as Record<string, unknown>;
  const gate = gateSnap?.exists ? gateFrom(gateSnap.data()) : GATE_OFF;

  return (
    <MeShell
      title="توثيق الهوية عبر النفاذ"
      lede="النفاذ الوطني الموحد هو الوسيلة التي تعتمدها الجهات الحكومية للتحقق من الهوية."
    >
      <NafathPanel
        verified={badgeFrom(v.nafathVerified)}
        verifiedAt={asString(v.nafathVerifiedAt)}
        gate={gate}
        outcome={(await searchParams).nafath}
      />
    </MeShell>
  );
}
