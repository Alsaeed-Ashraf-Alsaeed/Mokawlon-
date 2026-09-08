// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";

/**
 * A moderation notice on one of the author's own listings.
 *
 * `/me/ads` and `/me/properties` had grown near-identical blocks — a `.card`
 * with a red or amber border, a bold line, a muted line, and a link — written
 * out twice with slightly different padding and no shared idea of what an
 * alert looks like. There are exactly two kinds: something was refused
 * (`danger`) and something needs attention before it lapses (`warn`), and the
 * whole point of both is that the author reads the reason and acts on it, so
 * the action is part of the component rather than an afterthought under it.
 */
export function Notice({
  tone,
  title,
  body,
  action,
}: {
  tone: "danger" | "warn";
  title: React.ReactNode;
  body: React.ReactNode;
  action?: { href: string; label: string };
}) {
  const danger = tone === "danger";

  return (
    <div
      className={`flex gap-4 rounded-2xl border p-5 ${
        danger
          ? "border-red-200 bg-red-50/70"
          : "border-amber-200 bg-amber-50/70"
      }`}
    >
      <span
        aria-hidden="true"
        className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl ${
          danger ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"
        }`}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 8.5v5" />
          <path d="M12 17h.01" />
          <circle cx="12" cy="12" r="9" />
        </svg>
      </span>

      <div className="min-w-0 flex-1">
        <p className={`font-bold ${danger ? "text-red-900" : "text-amber-900"}`}>
          {title}
        </p>
        <p
          className={`mt-1.5 text-sm leading-relaxed ${
            danger ? "text-red-800" : "text-amber-800"
          }`}
        >
          {body}
        </p>
        {action && (
          <Link
            href={action.href}
            spinner={false}
            className={`link-rule mt-3 inline-flex text-sm font-bold ${
              danger ? "text-red-900" : "text-amber-900"
            }`}
          >
            {action.label}
          </Link>
        )}
      </div>
    </div>
  );
}
