// منصة مقاولون — the view counters' per-tab guard (W-2x), moved from BumpPropertyViewsLive.tsx and
// BumpRequestViewsLive.tsx into Firebase's engine, the only one that asks it: React runs effects twice under
// StrictMode, and one person re-reading a page during a visit is one viewer, with nothing on Firebase's side to say so.
// The new backend's counts an account once a day itself, and asks no guard here (`apiViewEngine`).

/** True the first time this tab asks for `key`, false after; true when storage throws. */
export function firstInTab(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
  } catch {
    // Private windows throw; double-counting one visit is the lesser wrong than not counting at all.
  }
  return true;
}
