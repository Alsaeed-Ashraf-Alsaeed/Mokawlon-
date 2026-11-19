// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { asVisitor } from "@/lib/auth/account";
import { loadIdeaPage } from "@/lib/data/ideaSurfaces";
import { NO_MAKER } from "@/lib/models/ideaView";
import { startFromBook, startFromIdea, type RequestStart } from "@/lib/models/requestStart";
import { ideabook } from "../../../../backend/core/src/ideabooks.ts";
import { UUID_PATTERN } from "../../../../backend/core/src/ids.ts";

const AN_ID = new RegExp(UUID_PATTERN);

/**
 * What the form opens with on the new backend, from the id it was reached with: an idea's page as every visitor reads
 * it (`loadIdeaPage`, core's C8 by id, behind its cache), or one of the visitor's own books (core's N2 as the visitor,
 * the books' row security: another account's book is none). One read, only when the form was reached from one; none
 * at all otherwise. Anything that names nothing opens the form as it opens from «أضف مشروع».
 */
export async function requestStartFor(from: { idea?: string; ideabook?: string }): Promise<RequestStart | null> {
  if (from.ideabook) {
    const id = from.ideabook;
    if (!AN_ID.test(id)) return null;
    const found = await asVisitor((tx) => ideabook(tx, id));
    const book = found?.value;
    if (!book || book.photos.length === 0) return null;
    return startFromBook({ title: book.title, items: book.photos });
  }
  if (from.idea) {
    const page = await loadIdeaPage(from.idea);
    if (page.kind !== "page") return null;
    const photo = page.view;
    // The name as stored where the page keeps it (the book's copy), else the one it draws unless that is the fallback.
    const name = photo.bookKey?.contractorName ?? (photo.maker.name === NO_MAKER ? "" : photo.maker.name);
    return startFromIdea({ imageUrl: photo.imageUrl, trades: photo.trades, contractorName: name });
  }
  return null;
}
