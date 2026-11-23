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
  /** The account's own city (readMe's), which a new project opens on as the app's form opens on `user.location`; none
   *  on Firebase. */
  homeCity?: string | null;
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
    homeCity: found.me.city?.name ?? null,
  };
}

/**
 * Publishing a project from the browser, with the catalogue's questions.
 *
 * `/request-quote` is the other door since 0511 (SITE-FUNNEL-ENRICH): it signs a visitor in and then draws THIS form, the full brief and its one
 * send, as the app's post form takes it; a project is not edited once it is sent. This door is for somebody already signed in.
 */
/** What the form opens with, read only when it was reached from an idea or a book: the reader (and the idea pages'
 *  loader behind it) is loaded for that alone. On the new backend only; a Firebase build opens the form as ever. */
async function startOf(from: { idea?: string; ideabook?: string }, api: boolean) {
  if (!api || (!from.idea && !from.ideabook)) return null;
  const { requestStartFor } = await import("@/lib/data/requestStart");
  return requestStartFor(from);
}

type Search = { searchParams: Promise<{ idea?: string | string[]; ideabook?: string | string[] }> };

/** One value of a parameter, or none: a repeated one names nothing. */
const one = (v: string | string[] | undefined) => (typeof v === "string" && v !== "" ? v : undefined);

/**
 * Reached from an idea (`?idea=`) or a book (`?ideabook=`) — the app's «اطلب هذا» — the form opens with what that
 * hands over (`requestStartFor`: read here, by its id, as the visitor), and sign-in comes back to the same address.
 */
export default async function NewRequestPage({ searchParams }: Partial<Search> = {}) {
  const q = (await searchParams) ?? {};
  const from = { idea: one(q.idea), ideabook: one(q.ideabook) };
  const api = signInFrom(process.env) === "api";
  const customer = api ? await apiCustomer() : await firebaseCustomer();
  if (!customer) {
    const back = from.ideabook ? `?ideabook=${encodeURIComponent(from.ideabook)}` : from.idea ? `?idea=${encodeURIComponent(from.idea)}` : "";
    redirect(`/login?next=${encodeURIComponent(`/me/requests/new${back}`)}`);
  }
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
      <RequestForm phone={customer.phone} owner={customer.owner} start={await startOf(from, api)} homeCity={customer.homeCity} />
    </MeShell>
  );
}
