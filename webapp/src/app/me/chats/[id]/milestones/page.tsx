// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «مراحل المشروع» (/me/chats/[id]/milestones): the milestones of a project chat's hire, the site's half of the app's
 * ProjectMilestonesPage (design D; the owner, 17 and 18 Nov 2026). Opened from the project chat's top card («المراحل»).
 *
 * READ in-process, as the visitor, in one transaction (asVisitor): core's threadMilestones — the API's GET
 * /chats/:id/milestones, through the chat as its caller reads it (`chat_threads_open`): a stranger, a chat a block closed, a chat
 * that is not a project's, and a pair with no hire on it are one answer, not found — then core's threadWithMessages for the
 * chat's names and figures: the other one's name («حساب غير موجود» once gone), the project's title and the price the customer
 * accepted (`about.agreedPrice`). It is asked with one message, the least it takes, and only once the hire was found. Core calls
 * per page: two (threadMilestones: the hire by its chat, its row, at most 50 milestones, at most 50 open asks; threadWithMessages:
 * the chat's row with its card, and one message). No session: the sign-in, back to this page.
 *
 * From the press, the route's loading.tsx draws the page's shell with the timeline's skeleton; the page's Suspense draws the same
 * while the read runs (MilestonesPageFallback), so one skeleton stands in until the page lands. Every step after that goes
 * through the API, in the browser (MilestonesPageView), and the page reads itself again when it is shown again.
 *
 * A first read that finds no page is said on the page with «إعادة المحاولة», as the app's page says it (`_waiting`): a chat not
 * there for the visitor (a stranger's, one a block closed, not a project's, no hire) is milestoneFailureText's not_found line, a
 * page this build cannot read or a read that failed is the general line. Only an address that is no chat's is not found.
 */
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { decodeSegment } from "@/lib/safe";
import { MeShell } from "@/components/me/MeShell";
import { AppLink as Link } from "@/components/nav/AppLink";
import { roomName } from "@/components/chat/roomClosure";
import { MilestonesPageView } from "@/components/milestones/MilestonesPageView";
import { MilestonesPageFallback } from "@/components/milestones/MilestonesSkeleton";
import { MilestonesFailed } from "@/components/milestones/MilestonesFailed";
import { milestoneFailureText } from "@/lib/api/milestoneMessages";
import { MILESTONES_PAGE_TITLE, milestonesAbout, milestonesPage } from "@/lib/models/projectMilestones";
import { threadWithMessages } from "../../../../../../../backend/core/src/chat.ts";
import { threadMilestones } from "../../../../../../../backend/core/src/milestones.ts";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const chatHref = (chatId: string) => `/me/chats/${encodeURIComponent(chatId)}`;
const signIn = (chatId: string) => `/login?next=${encodeURIComponent(`${chatHref(chatId)}/milestones`)}`;

export default async function ProjectMilestonesPage({ params }: Params) {
  const chatId = decodeSegment((await params).id);
  // Milestones exist on the new backend only; a chat's id is a uuid there, and any other is no chat.
  if (signInFrom(process.env) !== "api" || !UUID.test(chatId)) notFound();
  return (
    <Suspense fallback={<MilestonesPageFallback />}>
      <Milestones chatId={chatId} />
    </Suspense>
  );
}

/** Why the first read found no page, said on the page with «إعادة المحاولة» (the app's `_waiting`). */
const failedPage = (text: string) => (
  <MeShell title={MILESTONES_PAGE_TITLE}>
    <MilestonesFailed text={text} />
  </MeShell>
);

/** The hire's page and the chat's names and figures, in the visitor's one transaction; null with no session. */
function readMilestonesPage(chatId: string) {
  return asVisitor(async (tx) => {
    const page = await threadMilestones(tx, chatId);
    if (!page) return null;
    const room = await threadWithMessages(tx, chatId, 1);
    return room && { page, thread: room.thread, at: new Date().toISOString() };
  });
}

/** The page once read: the sign-in, why there is none, or the milestones. */
async function Milestones({ chatId }: { chatId: string }) {
  let found: Awaited<ReturnType<typeof readMilestonesPage>>;
  try {
    found = await readMilestonesPage(chatId);
  } catch {
    return failedPage(milestoneFailureText({ code: "internal" }));
  }
  if (!found) redirect(signIn(chatId));
  if (!found.value) return failedPage(milestoneFailureText({ code: "not_found" }));
  const { thread, at } = found.value;
  const page = milestonesPage(found.value.page);
  if (!page) return failedPage(milestoneFailureText({ code: "internal" }));

  // The project's own about (J3's card), when the chat still reads it: its title, and the price the customer accepted.
  const about = thread.about !== null && "agreedPrice" in thread.about ? thread.about : null;
  const projectTitle = about && about.title.trim() !== "" ? about.title : thread.projectSummary.trim();
  const otherName = roomName(thread.otherName, thread.otherGone);

  return (
    <MeShell
      title={MILESTONES_PAGE_TITLE}
      lede={milestonesAbout(projectTitle) || undefined}
      action={(
        <Link href={chatHref(chatId)} spinner={false} className="btn btn-quiet max-w-full gap-2 px-4 py-2 text-sm">
          <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden="true">
            <path d="M4 5.5A2.5 2.5 0 016.5 3h11A2.5 2.5 0 0120 5.5v8a2.5 2.5 0 01-2.5 2.5H10l-4.5 4v-4h0A2.5 2.5 0 014 13.5z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          </svg>
          <span className="truncate">{otherName}</span>
        </Link>
      )}
    >
      <MilestonesPageView chatId={chatId} initial={page} otherName={otherName} agreedPrice={about?.agreedPrice ?? null} now={at} />
    </MeShell>
  );
}
