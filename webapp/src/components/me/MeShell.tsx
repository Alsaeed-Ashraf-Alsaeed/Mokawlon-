// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { cache } from "react";
import { MeNav } from "@/components/me/MeNav";
import { Container } from "@/components/layout/Container";
import { signInFrom } from "@/lib/auth/signInMode";

/**
 * Which account this request is signed in as, for the rail: a customer, a contractor, or null where the build cannot
 * say (Firebase's document carries no account type a page reads) or nobody is signed in. The app's own test
 * (me_api.dart: `wasCustomer` is `role == 'customer'`). One read of the account per request at most — `cache` holds the
 * answer for the request — and none at all when the page passes the role it already read (`wasCustomer`).
 */
const railRole = cache(async (): Promise<boolean | null> => {
  if (signInFrom(process.env) !== "api") return null;
  try {
    // Fetched here, not at the top: a module that only wants `Empty` does not bring the sign-in's server code with it.
    const { currentAccount } = await import("@/lib/auth/account");
    const account = await currentAccount();
    return account ? account.role === "customer" : null;
  } catch {
    // The rail is navigation, never the page's gate: unread, it lists both roles' places.
    return null;
  }
});

/**
 * The frame every page under `/me` renders inside.
 *
 * It was a `max-w-2xl` column with a two-item breadcrumb and a heading. That is
 * a phone screen: one thing at a time, and the only way to anything else is
 * back. A web account area is a rail beside the content, so thirteen sections
 * are one click apart instead of two, and so a signed-in visitor can see at a
 * glance what the account even holds.
 *
 * The heading stays at `text-h2` rather than the public pages' `text-h1`: these
 * are utility screens inside an application, and shouting the word "الإعدادات"
 * at 48px would be a different kind of wrong from the one this fixes.
 */
export async function MeShell({
  title,
  children,
  action,
  lede,
  wasCustomer,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  lede?: React.ReactNode;
  /** Which account this is, when the page has already read it (the hub has); read once here otherwise. */
  wasCustomer?: boolean | null;
}) {
  const customer = wasCustomer !== undefined ? wasCustomer : await railRole();
  return (
    <main>
      <Container
        width="wide"
        className="grid gap-10 pb-[var(--section-y)] pt-8 lg:grid-cols-[15rem_minmax(0,1fr)]"
      >
        <MeNav wasCustomer={customer} />

        <div className="min-w-0">
          {/* The page's own header, lit as the site's heroes are but at the account's scale: a panel over the brand's
              colour field (the mesh's two drifting blobs — composited transforms — the hairline grid and a grain,
              fading out under the title so the words sit on white), a short accent stroke, and the title, the lede
              and the action rising in one after another (V's rise-in; none under reduced motion, which also stills
              the field). Its words and links are the page's, nothing added. */}
          <header className="relative isolate overflow-hidden rounded-panel border border-line/60 bg-surface px-5 py-6 edge-light sm:px-7 sm:py-7">
            <div
              aria-hidden="true"
              className="absolute inset-0 -z-10 [mask-image:linear-gradient(to_left,transparent_15%,#000_80%)]"
            >
              <div className="aurora opacity-60" />
              <div className="grid-lines absolute inset-0 opacity-50" />
              <div className="grain-layer absolute inset-0" />
            </div>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <span
                  aria-hidden="true"
                  className="rise-in mb-3 block h-1 w-10 rounded-full bg-[linear-gradient(90deg,var(--color-brand-splash),var(--color-accent))]"
                  style={{ "--i": 0 } as React.CSSProperties}
                />
                <h1 className="rise-in text-balance text-h2 font-extrabold" style={{ "--i": 1 } as React.CSSProperties}>
                  {title}
                </h1>
                {lede && (
                  <p
                    className="rise-in mt-2 max-w-xl text-pretty leading-relaxed text-ink-muted"
                    style={{ "--i": 2 } as React.CSSProperties}
                  >
                    {lede}
                  </p>
                )}
              </div>
              {action && (
                <div className="rise-in" style={{ "--i": 3 } as React.CSSProperties}>
                  {action}
                </div>
              )}
            </div>
          </header>

          <div className="pt-7">{children}</div>
        </div>
      </Container>
    </main>
  );
}

/** An empty state that says what to do next, not just that there is nothing. */
export function Empty({ text, cta }: { text: string; cta?: React.ReactNode }) {
  return (
    <div className="rounded-panel border border-dashed border-line px-6 py-14 text-center">
      <p className="text-ink-muted">{text}</p>
      {cta && <div className="mt-6">{cta}</div>}
    </div>
  );
}
