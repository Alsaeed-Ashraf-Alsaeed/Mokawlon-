// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { MeShell } from "@/components/me/MeShell";
import { MyQuoteSkeleton } from "@/components/me/myQuote/MyQuoteSkeleton";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { MY_QUOTE_TITLE } from "@/components/me/myQuote/myQuotePage";
import { MyQuoteView } from "@/components/me/myQuote/MyQuoteView";
import { readMyQuotePage } from "@/components/me/myQuote/readMyQuotePage";
import { MY_OFFERS_GONE_HREF } from "@/lib/models/myOffers";
import { signInFrom } from "@/lib/auth/signInMode";
import { decodeSegment } from "@/lib/safe";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: MY_QUOTE_TITLE };

type Params = { params: Promise<{ id: string }> };

/**
 * «عرضي على هذا المشروع» (the app's my_quote_page.dart, 243870b0 and after): the contractor's own quote on one project,
 * on a page of its own — `[id]` is the PROJECT's id, as the hired contractor's schedule beside it (`./plan`) takes it.
 * Top to bottom, the owner's order (16-17 Nov 2026, design C): the project's card; «فتح المحادثة» second, once the
 * customer accepted the quote; the quote — its path, the offer as sent, its stages and its message — with the price
 * talk's answers, the site visit and an accepted offer's commission in the steps they answer; the lock line where its
 * edit would be; «قيّم العميل» once the hire has ended; and «موقع المشروع» last, to the hired contractor alone. «تعديل
 * عرضك» and «سحب العرض» in the bar fixed at the bottom.
 *
 * The new backend's alone (a Firebase build has no such page, as the schedule's). The shell and a skeleton shaped like
 * the page come first; the read — ONE transaction as the visitor (readMyQuotePage) — streams in behind them. Read again
 * when the tab comes back into view and after every action on it (router.refresh()). A visitor not signed in is sent to
 * sign in and back. A project no longer shown to the visitor sends them back to «عروضي», told «لم يعد هذا المشروع متاحا»
 * (the app's my_offers_page.dart, which opens the quote's page only once the project's read found it); an address that
 * names no project at all is not found.
 */
export default async function MyQuotePage({ params }: Params) {
  if (signInFrom(process.env) !== "api") notFound();
  const id = decodeSegment((await params).id);
  return (
    <MeShell
      title={MY_QUOTE_TITLE}
      action={
        <Link href="/me/offers" className="btn btn-quiet px-4 py-2 text-sm">
          عروضي
        </Link>
      }
    >
      <ReadsAgainWhenShown />
      <Suspense fallback={<MyQuoteSkeleton />}>
        <MyQuote id={id} />
      </Suspense>
    </MeShell>
  );
}

async function MyQuote({ id }: { id: string }) {
  const read = await readMyQuotePage(id);
  if (read.kind === "signedOut") redirect(`/login?next=${encodeURIComponent(`/me/offers/${encodeURIComponent(id)}`)}`);
  if (read.kind === "gone") redirect(MY_OFFERS_GONE_HREF);
  if (read.kind === "missing") notFound();
  return <MyQuoteView view={read.view} now={new Date()} />;
}
