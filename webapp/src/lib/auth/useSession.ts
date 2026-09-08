// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "@/lib/firebase/client";

export interface SessionState {
  /** The signed-in phone number — the uid, and the same value a security rule
   *  sees as `request.auth.uid`. Null when signed out. */
  phone: string | null;
  /** True until Firebase has restored (or failed to restore) a session.
   *  Distinguishing "loading" from "signed out" matters: rendering a signed-out
   *  header for a moment on every load is a flicker users read as being logged
   *  out. */
  loading: boolean;
  user: User | null;
}

/**
 * The browser's view of who is signed in.
 *
 * Firebase restores the session from IndexedDB asynchronously, so the first
 * render is always `loading`. Server Components get the same answer from the
 * session cookie through `@/lib/auth/server` — the two are separate on purpose:
 * the cookie is what a server render can read, and this is what a client
 * component can react to.
 */
export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>({
    phone: null,
    loading: true,
    user: null,
  });

  useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      setState({ phone: user?.uid ?? null, loading: false, user });
    });
  }, []);

  return state;
}
