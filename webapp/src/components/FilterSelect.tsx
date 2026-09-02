"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

/**
 * One URL-backed filter dropdown.
 *
 * The boards each grew their own partial filter row — chips for a status here,
 * a dozen top trades there — and every new one repeated the two rules that
 * matter: keep the *other* params when one changes, and always drop `after`,
 * because a pagination cursor is a position in one ordered result set and
 * carrying it into a different set silently skips an arbitrary slice.
 *
 * Empty value means "the filter is off", encoded as the param's absence — the
 * server pages treat missing and empty alike, and absent keeps URLs canonical.
 */
export function FilterSelect({
  param,
  options,
  allLabel,
  label,
  basePath,
}: {
  param: string;
  options: string[];
  allLabel: string;
  label: string;
  basePath: string;
}) {
  const router = useRouter();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();
  const current = search.get(param) ?? "";

  function apply(value: string) {
    const p = new URLSearchParams(search);
    if (value) p.set(param, value);
    else p.delete(param);
    p.delete("after");
    const qs = p.toString();
    startTransition(() => router.push(qs ? `${basePath}?${qs}` : basePath));
  }

  return (
    <label className="min-w-0 flex-1">
      <span className="sr-only">{label}</span>
      <select
        value={current}
        disabled={pending}
        onChange={(e) => apply(e.target.value)}
        className="w-full rounded-card border border-line bg-surface px-3 py-2.5 text-sm text-ink transition-colors duration-fast focus:border-accent focus:outline-none disabled:opacity-60"
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}
