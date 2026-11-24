// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 *
 * The form sits in a card of glass on the brand's light — the hero's colour
 * field, faded in below the header's line so the top of the page is one white
 * — and the brand panel is the deep mesh with a grain, its reasons on glass
 * rows. Both columns arrive as the app's staggered entrance (transform and
 * opacity, stilled under reduced motion). The glass holds no fixed overlay:
 * a blur would make it the containing block of one, and neither form draws one.
 */
export function AuthShell({
  title,
  lede,
  children,
  footer,
  points,
}: {
  title: string;
  /** The line under the title; none where the page has none (the app's code page has the title alone). */
  lede?: string;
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
      {/* The form, on the brand's light */}
      <div className="relative isolate flex min-w-0 items-center justify-center overflow-hidden px-5 py-11 sm:px-8 lg:px-12 lg:py-14">
        <div aria-hidden="true" className="absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,transparent,#000_6rem)]">
          <div className="aurora opacity-60" />
          <div className="dot-grid absolute inset-0 opacity-60" />
          <div className="grain-layer absolute inset-0" />
        </div>

        <div className="stagger-in w-full max-w-md">
          <h1 className="text-balance text-h1 font-extrabold">{title}</h1>
          {lede && <p className="mt-4 text-lede leading-relaxed text-ink-muted">{lede}</p>}

          <div className="glass mt-9 rounded-[var(--radius-hero)] p-6 sm:p-8">{children}</div>

          {footer && <div className="mt-7 text-center">{footer}</div>}
        </div>
      </div>

      {/* The panel. `hidden` below `lg`, and nothing in it is unique to the
          page — no content is lost on a phone, which is the rule for anything
          a breakpoint removes. */}
      <aside className="mesh-deep grain relative isolate hidden overflow-hidden lg:flex lg:items-center">
        <div aria-hidden="true" className="dot-grid absolute inset-0 -z-10 opacity-40" />
        {/* The brand's name set large and fading, as the footer sets it. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-6 end-8 -z-10 select-none text-[8.5rem] font-extrabold leading-none text-white/[0.05]"
        >
          مقاولون
        </span>

        <div className="px-12 py-16">
          <Link href="/" spinner={false} className="rise-in inline-flex items-center gap-3">
            <Image
              src="/brand/icon_logo.png"
              alt=""
              width={44}
              height={44}
              className="size-10 rounded-2xl bg-white/10 object-contain p-1 shadow-[var(--shadow-inset-light)]"
            />
            <span className="text-xl font-extrabold text-white">مقاولون</span>
          </Link>

          <ul className="stagger-in mt-12 space-y-3.5">
            {points.map((p) => (
              <li key={p.t} className="glass-deep flex gap-4 rounded-2xl p-5">
                <span
                  aria-hidden="true"
                  className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-tint/15 text-tint"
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
