// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { safeImageUrl } from "@/lib/safe";
import { EDIT_AND_RESEND } from "@/lib/models/myProject";
import { TAKEN_DOWN_LABEL } from "@/lib/models/takenDown";

/**
 * TAKEDOWN-RO (0384): one of the owner's rows that a report's takedown hid, drawn in their own list READ-ONLY: no link
 * (a notice about it opens its read-only page, not a card here), and no action but the one below, since every other write door refuses it.
 * Nobody else's list has it. A PROJECT's has ONE action (0511, M14; the app's `_RequestCard`): `edit`, the address of its edit
 * page, drawn as «عدّل وأعد الإرسال» under the card — the edit makes a NEW project from it, as for a refused one; a hired one has
 * none (`ownerMayEdit`), and no other list passes it. `image` absent draws no picture (a project's row); null draws the empty frame. `aspect` is the
 * picture's shape, the shape of the cards beside it in its list: «إعلاناتي»'s ads are 16:10 (AdCard's), and a 4:3 picture there
 * stood its whole row 56px taller once the row's cards share their height (its subgrid); every other list keeps 4:3.
 */
export function TakenDownCard({ title, image, line, index = 0, aspect = "aspect-[4/3]", edit }: {
  title: string;
  image?: string | null;
  line?: string;
  index?: number;
  aspect?: string;
  /** The project's edit page, where «عدّل وأعد الإرسال» opens: none for a row that is not a replaceable project. */
  edit?: string;
}) {
  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <div className="panel flex h-full flex-col overflow-hidden">
        {image !== undefined && (
          <div className="relative overflow-hidden">
            {image ? (
              <Image src={safeImageUrl(image)} alt="" width={720} height={540} className={`${aspect} w-full bg-tint object-cover opacity-60`} />
            ) : (
              <div aria-hidden="true" className={`${aspect} w-full bg-tint`} />
            )}
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2 p-5">
          <p className="w-fit rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white">{TAKEN_DOWN_LABEL}</p>
          <h3 className="line-clamp-2 text-[17px] font-bold leading-snug">{title}</h3>
          {line && <p className="line-clamp-1 text-sm text-ink-muted">{line}</p>}
          {edit && (
            <Link
              href={edit}
              data-takedown-edit=""
              className="mt-auto inline-flex w-fit items-center gap-1.5 rounded-lg px-2.5 py-2 text-[13px] font-bold text-accent transition-colors duration-fast hover:bg-accent-soft max-sm:min-h-11"
            >
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 6.5l3 3" />
              </svg>
              {EDIT_AND_RESEND}
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}
