// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { currentMe } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { readPortfolio } from "../../../../../backend/core/src/me.ts";
import { SIGN_IN_CONFLICTS } from "@/lib/api/messages";
import { Empty, MeShell } from "@/components/me/MeShell";
import { PortfolioEditor, type PortfolioRow } from "@/components/me/PortfolioEditor";

export const dynamic = "force-dynamic";

/**
 * «أعمالي السابقة» (PORTFOLIO-site, B4/B5; owner, 3 Nov: the portfolio is on the API, and the site owes it): the
 * contractor's own projects, hidden rows included, read with the account in one transaction as the signed-in visitor
 * (`currentMe`, core's readPortfolio — the API's GET /me/portfolio), and the form that adds and removes them. The new
 * backend's only: the Firebase build never had the page, and new work goes to the new version alone. A customer has no
 * portfolio (B4 answers `not_a_contractor`), so the page says what the app's refusal says.
 */
export default async function PortfolioPage() {
  if (signInFrom(process.env) !== "api") notFound();
  const found = await currentMe((tx) => readPortfolio(tx));
  if (!found) redirect("/login?next=%2Fme%2Fportfolio");

  if (found.me.contractor === null) {
    return (
      <MeShell title="أعمالي السابقة">
        <Empty text={SIGN_IN_CONFLICTS.not_a_contractor} />
      </MeShell>
    );
  }

  const rows: PortfolioRow[] = (found.also ?? []).map((p) => ({
    id: p.id,
    title: p.title,
    note: p.note,
    imageUrl: p.imageUrl,
    photoCount: p.photos.length,
    gallery: p.gallery,
    isHidden: p.isHidden,
  }));

  return (
    <MeShell title="أعمالي السابقة">
      <PortfolioEditor initial={rows} />
    </MeShell>
  );
}
