// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { AppStoreBadges } from "@/components/AppStoreBadges";

/**
 * The frame around sign-in and sign-up.
 *
 * Both were a `max-w-md` column: a heading, a paragraph, a white card, a link.
 * That is exactly a phone screen, and on a desktop it is a narrow strip of
 * form in the middle of an otherwise empty page — the single most app-like
 * shape a website can have, because a website's sign-in is where the product
 * gets one last chance to say what it is.
 *
 * So: a split. The form keeps its measure — a form wider than about 30rem is
 * harder to fill in, not easier — and the space that was empty beside it now
 * carries the brand, the reasons to have an account, and the app links. On a
 * phone the panel drops away entirely and what is left is the column it always
 * was.
 */
export function AuthShell({
  title,
  lede,
  children,
  footer,
  points,
}: {
  title: string;
  lede: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  points: { t: string; d: string }[];
}) {
  return (
    /* The viewport-height floor is `lg:` only.
     *
     * It exists so the brand panel fills the split on a desktop. Applied at
     * every width it also centred the form inside a full phone screen, and a
     * short card — the phone step is one field and a button — then sat in the
     * middle of its own blank screen with the site footer stranded below it.
     * On a phone the column is just its content and its padding. */
    <div className="grid grid-cols-[minmax(0,1fr)] lg:min-h-[calc(100dvh-var(--header-h))] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
      {/* The form */}
      <div className="flex min-w-0 items-center justify-center px-5 py-11 sm:px-8 lg:px-12 lg:py-14">
        <div className="w-full max-w-md">
          <h1 className="text-balance text-h1 font-extrabold">{title}</h1>
          <p className="mt-4 text-lede leading-relaxed text-ink-muted">{lede}</p>

          <div className="panel mt-9 p-7 shadow-lift">{children}</div>

          {footer && <div className="mt-7 text-center">{footer}</div>}
        </div>
      </div>

      {/* The panel. `hidden` below `lg`, and nothing in it is unique to the
          page — no content is lost on a phone, which is the rule for anything
          a breakpoint removes. */}
      <aside className="band-deep relative isolate hidden overflow-hidden lg:flex lg:items-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 start-[-15%] -z-10 size-[30rem] rounded-full bg-[color-mix(in_srgb,var(--color-tint)_30%,transparent)] blur-[110px] animate-float-y"
        />

        <div className="px-12 py-16">
          <Link href="/" spinner={false} className="inline-flex items-center gap-3">
            <Image
              src="/brand/icon_logo.png"
              alt=""
              width={44}
              height={44}
              className="size-10 rounded-2xl bg-white/10 object-contain p-1"
            />
            <span className="text-xl font-extrabold text-white">مقاولون</span>
          </Link>

          <ul className="mt-12 space-y-8">
            {points.map((p) => (
              <li key={p.t} className="flex gap-4">
                <span
                  aria-hidden="true"
                  className="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-white/15 text-tint"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12.5 4.5 4.5L19 7" />
                  </svg>
                </span>
                <span>
                  <span className="block text-[17px] font-bold text-white">{p.t}</span>
                  <span className="mt-1.5 block leading-relaxed text-white/65">{p.d}</span>
                </span>
              </li>
            ))}
          </ul>

          <AppStoreBadges tone="light" className="mt-12" />
        </div>
      </aside>
    </div>
  );
}
