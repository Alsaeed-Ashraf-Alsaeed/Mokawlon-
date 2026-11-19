// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { currentMe } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { adminDb } from "@/lib/firebase/admin";
import { RequestForm } from "@/components/me/RequestForm";
import type { RequestOwner } from "@/components/me/requestEngine";
import { Empty, MeShell } from "@/components/me/MeShell";
import { AppLink as Link } from "@/components/nav/AppLink";
import { CONTRACTOR_INSTEAD, NOT_A_CUSTOMER } from "@/lib/requestPoster";

export const dynamic = "force-dynamic";

/** Whose project this is, from whichever sign-in this build runs. */
interface Customer {
  /** The customer's own number: whose draft the browser keeps. */
  phone: string;
  /** A contractor's account posts no request (NOT-A-CUSTOMER, 0369): known on the new backend only. */
  contractor?: boolean;
  /** Firebase's snapshot of the customer, written into the project; none on the new backend. */
  owner: RequestOwner | null;
  /** The account's type for the rail (me_api.dart's `role == 'customer'`), from this same read; unknown on Firebase. */
  wasCustomer?: boolean | null;
}

async function firebaseCustomer(): Promise<Customer | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  const snap = await adminDb().collection("users").doc(phone).get();
  const me = (snap.data() ?? {}) as Record<string, unknown>;
  return {
    phone,
    owner: {
      phone,
      name: typeof me.name === "string" ? me.name : "",
      imageUrl: typeof me.imageUrl === "string" ? me.imageUrl : "",
    },
  };
}

/**
 * The same on the new backend (W-2k): the account read as the signed-in visitor (`currentMe`, W-2a). The API knows the
 * customer by the sign-in, so nothing is snapshotted.
 */
async function apiCustomer(): Promise<Customer | null> {
  const found = await currentMe();
  if (!found) return null;
  // An account need not hold a number (readMe's phone may be none): the draft is then kept under none.
  return {
    phone: found.me.phone ?? "",
    owner: null,
    contractor: found.me.contractor !== null,
    wasCustomer: found.me.role === "customer",
  };
}

/**
 * Publishing a project from the browser, with the catalogue's questions.
 *
 * `/request-quote` is the other door and stays four questions long — it catches
 * visitors who have invested nothing yet, and its own header records the
 * completion cliff that makes lengthening it the wrong move. This door is for
 * somebody already signed in, who has.
 */
export default async function NewRequestPage() {
  const customer = signInFrom(process.env) === "api" ? await apiCustomer() : await firebaseCustomer();
  if (!customer) redirect("/login?next=%2Fme%2Frequests%2Fnew");
  if (customer.contractor) {
    return (
      <MeShell title="مشروع جديد" wasCustomer={customer.wasCustomer ?? null}>
        <Empty text={NOT_A_CUSTOMER} />
        <p className="mt-4 text-center">
          <Link href={CONTRACTOR_INSTEAD.href} className="font-semibold text-accent">{CONTRACTOR_INSTEAD.label}</Link>
        </p>
      </MeShell>
    );
  }

  return (
    <MeShell
      title="مشروع جديد"
      wasCustomer={customer.wasCustomer ?? null}
      lede="كل سؤال هنا سؤال يسأله المقاول قبل أن يسعّر. الإجابة عنها الآن تعني عروضاً بأرقام بدل «السعر بعد المعاينة»."
    >
      <RequestForm phone={customer.phone} owner={customer.owner} />
    </MeShell>
  );
}
