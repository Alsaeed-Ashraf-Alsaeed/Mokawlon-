// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE ROOM A SAVE DOOR HOLDS FROM THE FIRST PAINT (the Opus review of batch G, L3; the lead's call). The heart on a property, a listing, a
 * contractor's page and the bookmark on a project are drawn on the client: a guest's (`GuestToggle`, `GuestHeart`) once the browser has said
 * who is looking, a signed-in visitor's once its list is read. The pages are cached for everybody, so the server's HTML has no door, and the
 * door's arrival used to move what is beside it: «مشاركة» halved its width in the row it shares, and the project's save panel (`empty:hidden`)
 * appeared after the page was drawn.
 *
 * So the gate (`SaveToggle`) puts THIS in the server's HTML in a build for the new backend, in the door's own size: the same `btn flex-1`
 * box, invisible, inert and hidden from assistive technology (`aria-hidden`, `inert`, `visibility: hidden`: no focus, no reading, no press),
 * with a child so the project's box is not `:empty`. The door that takes its place is drawn right after it, carries `data-save-door`, and
 * `globals.css` takes the room away at that moment (`[data-save-room]:has(~ [data-save-door])`), so nothing moves. Where the page decides
 * there is no door (the visitor's own advert: `HiddenFromOwner` unmounts the gate), the room goes with it.
 */
export function SaveDoorRoom({ compact = false }: { compact?: boolean }) {
  return compact ? (
    <span data-save-room="" aria-hidden="true" inert className="invisible grid size-9 place-items-center">
      <span className="size-4" />
    </span>
  ) : (
    <span data-save-room="" aria-hidden="true" inert className="btn invisible flex-1 border border-transparent text-sm">
      <span className="size-4" />
      حفظ
    </span>
  );
}
