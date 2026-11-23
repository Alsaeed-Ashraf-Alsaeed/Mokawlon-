// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The end of an ad's card on «عقاراتي» (my_properties_page.dart's `_actions`, design C, 16 Nov 2026: the edit button in
 * the card it edits): «تعديل» in sight, the rest under «إجراءات» — the pause switch, the deal, the delete, the writes an
 * owner makes without re-entering review. While one of them runs, the spinner stands where the menu was and «تعديل»
 * waits; a done write shows a ✓ there for a moment, and the page reads again. What each writes is the build's engine's
 * (`./myPropertyChoice`): Firebase's document, or the new backend's flags route and withdrawal (W-2f). Editing — which
 * DOES re-enter review — opens the /me/properties/new composer by `?edit=`. The deal opens in the site's sheet (the app's
 * bottom sheet), the delete asks in the site's dialog (the app's showConfirmDialog), and a write that did not land says
 * why in the site's toast for the app's four seconds (showAlertToast).
 */
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { useRouter } from "next/navigation";
import { DEAL_STATUS_LABEL, type PropertyDealStatus } from "@/lib/models/property";
import { actionsMenuOf, MY_PROPERTY_WORDS as W } from "@/lib/models/myProperty";
import type { PropertyFlags } from "@/lib/api/properties";
import { FAST, seconds } from "@/lib/motion";
import { loadMyPropertyEngine } from "./myPropertyChoice";
import { Dialog } from "@/components/ui/Dialog";
import { Sheet } from "@/components/ui/Sheet";
import { REMOVE_FAILED, UPDATE_FAILED, type MyPropertyRow } from "./myPropertyEngine";
import { sayAlert } from "./sayToast";
import { requireNafath } from "@/components/me/nafath/requireNafath";

type Open = "deal" | "remove" | null;

export function MyPropertyActions({ property }: { property: MyPropertyRow }) {
  const router = useRouter();
  const reduce = useReducedMotion() ?? false;
  const [busy, setBusy] = useState(false);
  const [settled, setSettled] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState<Open>(null);
  const box = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // The menu closes on a press outside it and on Escape, as every menu here does.
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setMenu(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [menu]);

  // The ✓ of a done write stays a moment, then the menu comes back.
  useEffect(() => {
    if (!settled) return;
    const t = window.setTimeout(() => setSettled(false), 900);
    return () => window.clearTimeout(t);
  }, [settled]);

  async function write(flags: PropertyFlags, otherwise: string = UPDATE_FAILED) {
    // Switched back on, or taken back from closed, it is offered again: Nafath first (requireNafath; 0498). Pausing,
    // reserving and closing are never asked.
    if ((flags.isActive === true || (flags.dealStatus !== undefined && property.dealStatus === "closed")) && !(await requireNafath())) return;
    setBusy(true);
    try {
      const done = await (await loadMyPropertyEngine()).setFlags(property.id, flags);
      if (done.ok) router.refresh();
      else {
        sayAlert(done.message);
        if (done.reload) router.refresh();
      }
      setSettled(done.ok);
    } catch {
      sayAlert(otherwise);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setSheet(null);
    setBusy(true);
    try {
      const done = await (await loadMyPropertyEngine()).remove(property.id);
      if (done.ok) router.refresh();
      else sayAlert(done.message);
    } catch {
      sayAlert(REMOVE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  function pickDeal(next: PropertyDealStatus) {
    setSheet(null);
    if (next !== property.dealStatus) void write({ dealStatus: next }, W.dealFailed);
  }

  const swap = { initial: { opacity: 0, scale: reduce ? 1 : 0.6 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: reduce ? 1 : 0.6 }, transition: { duration: reduce ? 0 : seconds(FAST) } };
  const item = "flex w-full items-center rounded-xl px-3.5 py-2.5 text-start text-sm max-sm:min-h-11 transition-colors duration-fast hover:bg-tint focus-visible:bg-tint focus-visible:outline-none";

  return (
    <div ref={box} className="relative flex min-w-0 items-center gap-1" data-actions={property.id}>
      {/* The form says the rest: its button reads «إعادة الإرسال للمراجعة» on an edit. */}
      <Link
        href={`/me/properties/new?edit=${encodeURIComponent(property.id)}`}
        aria-disabled={busy || undefined}
        className={`inline-flex min-w-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-bold text-accent max-sm:min-h-11 transition-[background-color,opacity,transform,scale] duration-fast hover:bg-accent/10 active:scale-[0.97] ${busy ? "pointer-events-none opacity-50" : ""}`}
      >
        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
        </svg>
        <span className="truncate">{property.editLabel}</span>
      </Link>

      <span className="relative grid size-10 shrink-0 place-items-center max-sm:size-11">
        <AnimatePresence mode="popLayout" initial={false}>
          {busy ? (
            <motion.span key="busy" {...swap} role="status" aria-label="…" className="size-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
          ) : settled ? (
            <motion.span key="done" {...swap} aria-hidden="true" className="text-base font-black text-accent">✓</motion.span>
          ) : (
            <motion.button
              key="menu"
              {...swap}
              type="button"
              title={W.actions}
              aria-label={W.actions}
              aria-haspopup="menu"
              aria-expanded={menu}
              aria-controls={menu ? menuId : undefined}
              onClick={() => setMenu((m) => !m)}
              className="grid size-10 place-items-center rounded-full text-ink-muted max-sm:size-11 transition-[background-color,color,scale] duration-fast hover:bg-tint hover:text-ink active:scale-90"
            >
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </svg>
            </motion.button>
          )}
        </AnimatePresence>
      </span>

      <AnimatePresence>
        {menu && !busy && (
          // Upward from the button, so the card below never covers it.
          <motion.div
            key="menu"
            id={menuId}
            role="menu"
            aria-label={W.actions}
            className="absolute bottom-full end-0 z-30 mb-1 w-56 origin-bottom rounded-2xl border border-line/70 bg-surface/95 p-1.5 shadow-2xl backdrop-blur-md"
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 6 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 4 }}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 34 }}
          >
            {/* No switch over a lapsed licence or an ended run, which it cures neither of (the API refuses both, and the
                worker's sweep switches a lapsed ad off again), nor over an ad the FAL's end hid (fal_hidden) until the
                renewal: `actionsMenuOf`. */}
            {actionsMenuOf(property).map((a) =>
              a === "switch" ? (
                <button key={a} type="button" role="menuitem" className={item} onClick={() => { setMenu(false); void write({ isActive: !property.isActive }); }}>
                  {property.isActive ? "إيقاف مؤقت" : "إعادة التشغيل"}
                </button>
              ) : a === "deal" ? (
                <button key={a} type="button" role="menuitem" className={item} onClick={() => { setMenu(false); setSheet("deal"); }}>
                  {W.deal}
                </button>
              ) : (
                <button key={a} type="button" role="menuitem" className={`${item} text-red-700 hover:bg-red-50`} onClick={() => { setMenu(false); setSheet("remove"); }}>
                  {W.remove}
                </button>
              ),
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <Sheet open={sheet === "deal"} onClose={() => setSheet(null)} title={W.dealTitle} size="sm">
        <ul className="flex flex-col gap-1.5">
          {(Object.keys(DEAL_STATUS_LABEL) as PropertyDealStatus[]).map((s) => {
            const now = s === property.dealStatus;
            return (
              <li key={s}>
                <button
                  type="button"
                  aria-pressed={now}
                  data-deal={s}
                  onClick={() => pickDeal(s)}
                  className={`flex w-full items-center justify-center gap-2 rounded-2xl border px-4 py-3.5 text-sm transition-[background-color,border-color,transform,scale] duration-fast active:scale-[0.98] ${
                    now ? "border-accent/40 bg-accent/10 font-bold text-accent" : "border-line bg-surface text-ink hover:border-accent/40 hover:bg-tint"
                  }`}
                >
                  {now && <span aria-hidden="true">✓</span>}
                  {DEAL_STATUS_LABEL[s]}
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>

      <Dialog
        open={sheet === "remove"}
        onClose={() => setSheet(null)}
        title={W.removeTitle}
        description={W.removeBody}
        tone="danger"
        actions={
          <>
            <button type="button" onClick={() => void remove()}
              className="btn flex-1 bg-red-700 text-white transition-[background-color,transform,scale] duration-fast hover:bg-red-800 active:scale-[0.98]">
              {W.removeConfirm}
            </button>
            <button type="button" onClick={() => setSheet(null)} className="btn btn-outline flex-1">{W.cancel}</button>
          </>
        }
      />
    </div>
  );
}
