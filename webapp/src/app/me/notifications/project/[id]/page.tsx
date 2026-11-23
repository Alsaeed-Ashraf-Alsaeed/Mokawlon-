// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { decodeSegment } from "@/lib/safe";
import { asksForQuote, projectNoticeDoor, projectNoticeHref, type ProjectFound } from "@/lib/models/notification";
import { UUID_PATTERN } from "../../../../../../../backend/core/src/ids.ts";
import { readMe } from "../../../../../../../backend/core/src/me.ts";
import { myRequestOrTakedownById, replacementOf } from "../../../../../../../backend/core/src/request-write.ts";
import { requestById } from "../../../../../../../backend/core/src/request-detail.ts";
import { myQuote } from "../../../../../../../backend/core/src/application-write.ts";
import { NOTIFICATION_TYPES } from "../../../../../../../backend/core/src/notifications.ts";

export const dynamic = "force-dynamic";

/** A project's id as the API takes one (core's UUID_PATTERN, which D10, D2 and D12 check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);
const KINDS: ReadonlySet<string> = new Set(NOTIFICATION_TYPES);

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ type?: string | string[]; n?: string | string[] }> };

const one = (v: string | string[] | undefined): string | null => (typeof v === "string" && v !== "" ? v : null);

/**
 * What a project's notice is about, read on tap as the app reads it (resolveNotificationTarget's request branch): the
 * reader's own project first (D10, core's myRequestOrTakedownById: it reads a project a report's takedown hid to its owner, whose notice
 * opens its read-only page and never its offers; an old id its customer replaced opens the replacement, as `fetchMineDetail` follows
 * `replacedBy`), then, for whoever is shown the board (the app's
 * seesProjectsBoard: not a customer), the board's (D2, requestById), and only when the notice's kind asks it, the reader's
 * quote on it (D12, myQuote). One transaction as the visitor, one to three reads, only on tap. Null for nobody signed in.
 */
async function findProject(id: string, type: string | null): Promise<ProjectFound | null> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    if (!me) return null;
    if (!AN_ID.test(id)) return { none: true } as const;
    const mine = await myRequestOrTakedownById(tx, id);
    if (mine) return { mine: { status: mine.status, takenDown: mine.takenDown } };
    // The old id of a project its customer REPLACED (the review's S1): the app's `mineDetailById` follows `replacedBy`, so «عرض جديد» on it opens
    // the NEW project's offers. One more key read, owner-only, asked only where nothing else would open (never before the board's read).
    const replaced = async () => {
      const to = await replacementOf(tx, id);
      const next = to ? await myRequestOrTakedownById(tx, to) : null;
      return to && next ? ({ mine: { status: next.status, takenDown: next.takenDown, id: to } } as const) : ({ none: true } as const);
    };
    if (me.role !== "contractor") return replaced();
    const board = await requestById(tx, id);
    if (!board) return replaced();
    const hasQuote = asksForQuote(type, board.status) ? (await myQuote(tx, id)) !== null : false;
    return { board: { status: board.status }, hasQuote };
  });
  return found?.value ?? null;
}

/**
 * The door a project's notice opens (the app's 0e6c9866, 4c7d7457, and the owner's 17 Nov offers page): it reads what the
 * notice is about and sends the reader on to the page that holds it — their own project or its offers, «عرضي على هذا
 * المشروع», or the project's page. Nothing to open goes back to the inbox, which says «لم يعد هذا العنصر متاحا» on the row.
 */
export default async function ProjectNoticeDoor({ params, searchParams }: Params) {
  if (signInFrom(process.env) !== "api") notFound();
  const id = decodeSegment((await params).id);
  const asked = await searchParams;
  const raw = one(asked.type);
  const type = raw !== null && KINDS.has(raw) ? raw : null;
  const notice = one(asked.n);
  const found = await findProject(id, type);
  if (!found) redirect(`/login?next=${encodeURIComponent(projectNoticeDoor(id, type, notice))}`);
  const href = projectNoticeHref(id, type, found);
  if (href) redirect(href);
  redirect(notice ? `/me/notifications?gone=${encodeURIComponent(notice)}` : "/me/notifications?gone=1");
}
