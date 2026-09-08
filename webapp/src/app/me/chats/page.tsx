// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myThreads } from "@/lib/data/chat";
import { displayName, otherParty } from "@/lib/models/chat";
import { MeShell, Empty } from "@/components/me/MeShell";
import { Reveal } from "@/components/motion/Reveal";

export const dynamic = "force-dynamic";

export default async function ChatsPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fchats");

  const threads = await myThreads(phone);

  return (
    <MeShell title="المحادثات">
      {threads.length === 0 ? (
        <Empty
          text="لا توجد محادثات"
          cta={
            <Link href="/contractors" className="btn btn-primary">
              تصفح المقاولين وابدأ محادثة
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {threads.map((t, i) => {
            const other = otherParty(t, phone);
            const unread = t.unread[phone] ?? 0;
            return (
              <li key={t.id}>
                <Reveal index={i % 6}>
                  <Link
                    href={`/me/chats/${encodeURIComponent(t.id)}`}
                    className="card lift flex items-center gap-4 p-5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-bold">
                        {displayName(t, other) || other}
                      </p>
                      {t.projectSummary && (
                        <p className="truncate text-xs text-ink-faint">
                          {t.projectSummary}
                        </p>
                      )}
                      <p className="mt-0.5 truncate text-sm text-ink-muted">
                        {t.lastMessageText}
                      </p>
                    </div>
                    {unread > 0 && (
                      <span className="grid min-w-6 shrink-0 place-items-center rounded-full bg-accent px-1.5 py-0.5 text-xs font-semibold tabular-nums text-white">
                        {unread}
                      </span>
                    )}
                  </Link>
                </Reveal>
              </li>
            );
          })}
        </ul>
      )}
    </MeShell>
  );
}
