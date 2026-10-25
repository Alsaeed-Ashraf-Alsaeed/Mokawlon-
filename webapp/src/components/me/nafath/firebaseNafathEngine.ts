// منصة مقاولون — starting a verification on Firebase (W-3d): the panel's call to nafathStart, moved here word for word
// from NafathPanel.tsx.
import { getFunctions, httpsCallable, type FunctionsError } from "firebase/functions";
import { firebaseApp } from "@/lib/firebase/client";
import { startFailureCode } from "@/lib/nafath";
import type { NafathEngine } from "./nafathEngine";

/** Matches `TRIGGER_REGION` in `backend/functions/index.js`. */
const REGION = "us-central1";

export const firebaseNafathEngine: NafathEngine = {
  async start() {
    try {
      const call = httpsCallable<Record<string, never>, { authorizeUrl: string }>(
        getFunctions(firebaseApp, REGION),
        "nafathStart",
      );
      const { data } = await call({});
      if (!data?.authorizeUrl) throw new Error("no_url");
      return { ok: true, authorizeUrl: data.authorizeUrl };
    } catch (e) {
      return { ok: false, code: startFailureCode(e as FunctionsError) };
    }
  },
};
