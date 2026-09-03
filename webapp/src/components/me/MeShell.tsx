import { AppLink as Link } from "@/components/nav/AppLink";

export function MeShell({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-8">
      <nav aria-label="مسار" className="text-sm text-ink-faint">
        <Link href="/me" className="hover:text-accent">
          حسابي
        </Link>
        <span className="mx-1.5">/</span>
        <span className="text-ink-muted">{title}</span>
      </nav>
      <div className="mt-2 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{title}</h1>
        {action}
      </div>
      {children}
    </main>
  );
}

/** An empty state that says what to do next, not just that there is nothing. */
export function Empty({ text, cta }: { text: string; cta?: React.ReactNode }) {
  return (
    <div className="mt-10 text-center">
      <p className="text-ink-faint">{text}</p>
      {cta && <div className="mt-4">{cta}</div>}
    </div>
  );
}
