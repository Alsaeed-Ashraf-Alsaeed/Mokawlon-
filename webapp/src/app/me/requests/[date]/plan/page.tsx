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
import { applicationFromJson } from "@/lib/models/application";
import type { SeedStage } from "@/components/me/PlanBoard";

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

  // Only when there is no plan yet — so this is one extra read, once per
  // project, never on a repeat visit. What it buys is the difference between a
  // plan that opens on the schedule the contractor actually bid and one that
  // opens on a generic five-stage villa template the customer has to retype.
  //
  // A staged offer already IS a schedule: the contractor wrote it, the customer
  // compared it against rivals, and accepting it agreed to it. Making them
  // re-enter it would also throw away the per-milestone descriptions, which are
  // the only thing that made the bid comparable in the first place.
  let seed: {
    stages: SeedStage[];
    trade: string;
    total: number;
    contractorPhone: string;
    contractorName: string;
  } | null = null;
  if (!plan) {
    const offers = await adminDb()
      .collection("users").doc(phone)
      .collection("askedServices").doc(serviceDate)
      .collection("applications")
      .where("status", "==", "approved")
      .limit(1)
      .get();
    const request = await adminDb()
      .collection("users").doc(phone)
      .collection("askedServices").doc(serviceDate)
      .get();

    const won = offers.docs[0];
    if (won) {
      const a = applicationFromJson(won.data() as Record<string, unknown>, won.id);
      const services = request.data()?.services;
      seed = {
        stages: a.proposedStages.map((st) => ({
          id: st.id,
          title: st.title,
          amount: st.amount,
          note: st.note,
        })),
        // The trade decides which template a lump-sum offer opens on: seeding a
        // تشطيب job with «الأساسات والقواعد» is how a plan stops being a record
        // of anything.
        trade: Array.isArray(services) && typeof services[0] === "string"
          ? services[0]
          : "",
        total: a.price,
        // Who won. The board stamps this onto the plan it creates — without it
        // the contractor is an observer of their own project — and addresses
        // the «خطة دفعات جديدة» notification to it. The offer is already read
        // here, so both cost nothing.
        contractorPhone: a.contractorPhone,
        contractorName: a.contractorName,
      };
    }
  }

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
        seed={seed}
      />
    </MeShell>
  );
}
