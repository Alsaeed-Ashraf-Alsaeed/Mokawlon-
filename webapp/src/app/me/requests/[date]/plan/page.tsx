// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { adminDb } from "@/lib/firebase/admin";
import { planFromJson } from "@/lib/models/projectPlan";
import { PlanBoard } from "@/components/me/PlanBoard";
import { MeShell } from "@/components/me/MeShell";
import { decodeSegment } from "@/lib/safe";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ date: string }> };

export default async function PlanPage({ params }: Params) {
  const phone = await currentPhone();
  const serviceDate = decodeSegment((await params).date);
  if (!phone) {
    redirect(`/login?next=${encodeURIComponent(`/me/requests/${encodeURIComponent(serviceDate)}/plan`)}`);
  }

  // Scoped to the signed-in user's own project. The plan lives under
  // `users/{customerPhone}/askedServices/{date}/plan/agreement`, and taking the
  // customer phone from the session rather than the URL is what stops this page
  // being "show me anybody's payment schedule".
  const snap = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("askedServices")
    .doc(serviceDate)
    .collection("plan")
    .doc("agreement")
    .get();

  const plan = snap.exists
    ? planFromJson(snap.data() as Record<string, unknown>)
    : null;

  return (
    <MeShell title="خطة الدفعات">
      <p className="mt-1 text-sm text-ink-faint">
        <Link href="/me/requests" className="text-accent">
          طلباتي
        </Link>
      </p>
      <PlanBoard
        customerPhone={phone}
        serviceDate={serviceDate}
        initial={plan}
        viewer={phone}
      />
    </MeShell>
  );
}
