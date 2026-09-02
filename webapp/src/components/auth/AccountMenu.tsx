"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useSession } from "@/lib/auth/useSession";
import { signOut } from "@/lib/auth/session";

/**
 * The header's account area.
 *
 * Renders nothing while the session is restoring rather than showing "sign in"
 * and swapping it a moment later — that flicker reads as having been logged
 * out, which is worse than a brief gap.
 */
export function AccountMenu() {
  const { phone, loading } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  if (loading) return <span className="w-16" aria-hidden="true" />;

  if (!phone) {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(pathname)}`}
        className="shrink-0 rounded-pill px-3 py-1.5 text-sm font-medium text-accent transition-colors duration-fast hover:bg-tint"
      >
        دخول
      </Link>
    );
  }

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Link
        href="/me"
        className="rounded-pill px-3 py-1.5 text-sm font-medium text-accent transition-colors duration-fast hover:bg-tint"
      >
        حسابي
      </Link>
      <button
        type="button"
        onClick={async () => {
          await signOut();
          router.replace("/");
          router.refresh();
        }}
        className="rounded-pill px-2 py-1.5 text-sm text-ink-faint transition-colors duration-fast hover:text-ink"
      >
        خروج
      </button>
    </div>
  );
}
