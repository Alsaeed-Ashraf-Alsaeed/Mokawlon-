// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The standing reminder and the publish interception.
 *
 * `NafathBanner` is NOT dismissible, because it is the honest state of the
 * account rather than a message about it — an unverified publisher will
 * eventually be refused at publish time, and hiding that until the refusal
 * would be the unkind way to tell them. The introduction, which can be put off
 * («لاحقًا»), is the home's: components/me/nafath/NafathPrompt.tsx, as the app
 * asks it on its home (nafath_notice.dart's NafathPromptSheet).
 *
 * Both are hidden the moment the badge exists, and both are read-only: the flag
 * is server-owned and nothing here can write it. Nothing here is interactive, so
 * this module is the server's; the introduction is the client island.
 */
import { AppLink as Link } from "@/components/nav/AppLink";
import { nafathCopy, type NafathGate } from "@/lib/nafath";

export function NafathBanner({
  verified,
  gate,
}: {
  verified: boolean;
  gate: NafathGate;
}) {
  if (verified) return null;
  const copy = nafathCopy(gate);
  return (
    <div className="card mb-6 border-warning/40 bg-warning/5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-semibold text-ink">{copy.title}</p>
          <p className="mt-1 text-sm leading-7 text-ink-muted">{copy.body}</p>
        </div>
        <Link href="/me/nafath" className="btn btn-primary shrink-0">
          {copy.cta}
        </Link>
      </div>
    </div>
  );
}

/**
 * The publish interception.
 *
 * Rendered **instead of** the composer, not over it: a form that collects
 * twenty fields and refuses at the last button is the arrangement that wastes
 * the most of somebody's evening.
 *
 * It appears only when `requiredForPublishers` is on, which is not today. While
 * the gate is off an unverified publisher sees `NafathBanner` above a working
 * form instead — an invitation, not a wall, because the rules would let the
 * write through and the product must not claim otherwise.
 */
export function NafathPublishBlock({ gate }: { gate: NafathGate }) {
  const copy = nafathCopy(gate);
  return (
    <div className="card border-danger/30 bg-danger/5 p-6">
      <p className="text-h3 font-bold text-ink">{copy.title}</p>
      <p className="mt-3 text-sm leading-8 text-ink-muted">{copy.blocked}</p>
      <p className="mt-2 text-sm leading-8 text-ink-muted">
        تشترط الهيئة العامة للعقار (المادة الثامنة/٢) توثيق هوية كل من ينشر
        إعلاناً عقارياً عبر النفاذ الوطني الموحد.
      </p>
      <Link href="/me/nafath" className="btn btn-primary mt-6">
        {copy.cta}
      </Link>
    </div>
  );
}
