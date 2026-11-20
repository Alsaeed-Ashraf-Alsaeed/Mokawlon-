// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { safeImageUrl } from "@/lib/safe";
import { TAKEN_DOWN_LABEL } from "@/lib/models/takenDown";

/**
 * TAKEDOWN-RO (0384): one of the owner's rows that a report's takedown hid, drawn in their own list READ-ONLY: no link,
 * since its page is gone (its owner detail answers 404 to them too), and no action, since every write door refuses it.
 * Nobody else's list has it. `image` absent draws no picture (a project's row); null draws the empty frame. `aspect` is the
 * picture's shape, the shape of the cards beside it in its list: «إعلاناتي»'s ads are 16:10 (AdCard's), and a 4:3 picture there
 * stood its whole row 56px taller once the row's cards share their height (its subgrid); every other list keeps 4:3.
 */
export function TakenDownCard({ title, image, line, index = 0, aspect = "aspect-[4/3]" }: {
  title: string;
  image?: string | null;
  line?: string;
  index?: number;
  aspect?: string;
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
        </div>
      </div>
    </li>
  );
}
