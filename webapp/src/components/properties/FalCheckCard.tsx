// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A broker's FAL, once per account (0484; the owner, 18 Nov 2026), as the app's FalCheckCard: read by GET /rega/fal when
 * shown; verified and current it is a ✓ line, otherwise the number and «تحقق الآن» (POST /rega/fal/check). Every change
 * of what the account holds goes to `onChanged` — null while it could not be read. The property form's last step and
 * «عقاراتي»'s renewal draw the same card: a valid check is also the renewal that brings back the ads its end hid.
 * Shown again it reads again quietly (the owner's rule of 12 Nov 2026; fal_check_card.dart's readAgain), keeping what was
 * typed: through D's one helper, the tab back in view, a back-forward restore, a return inside the site.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import {
  checkFal, falAnswerText, falOkText, readFal, regaFailureText, REGA_WORDS, type FalView,
} from "@/lib/rega";
import { RegaCheckRow } from "./RegaCheckRow";

export function FalCheckCard({ enabled, onChanged }: { enabled: boolean; onChanged: (fal: FalView | null) => void }) {
  const [fal, setFal] = useState<FalView | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [reading, setReading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [number, setNumber] = useState("");
  const told = useRef(onChanged);
  const busy = useRef(false);
  useEffect(() => { told.current = onChanged; }, [onChanged]);

  /** GET /rega/fal; `quiet` (shown again) keeps what the card shows when it fails, and draws no spinner. */
  const read = useCallback(async (quiet: boolean) => {
    if (busy.current) return;
    busy.current = true;
    const got = await readFal().catch(() => ({ ok: false as const, code: "unavailable" }));
    busy.current = false;
    if (!got.ok) {
      if (!quiet) { setFal(null); setAnswer(regaFailureText(got.code)); setReading(false); told.current(null); }
      return;
    }
    setFal(got.value);
    if (!quiet || got.value.current) setAnswer(null);
    setNumber((typed) => (typed.trim() === "" && got.value.number ? got.value.number : typed));
    setReading(false);
    told.current(got.value);
  }, []);

  useEffect(() => {
    void read(false);
  }, [read]);
  useReadsAgainWhenShown(() => {
    void read(true);
  });

  async function check() {
    const typed = number.trim();
    if (!typed) { setAnswer(REGA_WORDS.falFirst); return; }
    setChecking(true);
    setAnswer(null);
    busy.current = true;
    const r = await checkFal(typed).catch(() => ({ ok: false as const, code: "unavailable" }));
    busy.current = false;
    setChecking(false);
    if (!r.ok) { setAnswer(falAnswerText(r.code)); return; }
    setFal(r.value.fal);
    setAnswer(r.value.status === "verified" ? null : falAnswerText(r.value.status));
    told.current(r.value.fal);
  }

  const ok = fal?.current === true;
  return (
    <div className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-soft" data-card="fal">
      <p className="text-sm font-bold text-ink">{REGA_WORDS.falTitle}</p>
      <p className="mt-1 text-xs leading-relaxed text-ink-faint">{REGA_WORDS.falLede}</p>
      {reading ? (
        <p className="mt-3 flex items-center gap-2 text-xs text-ink-muted">
          <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
          {REGA_WORDS.falReading}
        </p>
      ) : fal === null ? (
        <div className="mt-3 flex items-center gap-3">
          <p className="flex-1 text-xs leading-relaxed text-red-700" role="alert">{answer ?? regaFailureText("unavailable")}</p>
          <button type="button" disabled={!enabled} onClick={() => { setReading(true); void read(false); }}
            className="rounded-lg px-3 py-2 text-sm font-bold text-accent max-sm:min-h-11 transition-[background-color,scale] duration-fast hover:bg-accent-soft active:scale-[0.97] disabled:opacity-60">
            {REGA_WORDS.falRetry}
          </button>
        </div>
      ) : ok ? (
        <RegaCheckRow name="fal" ok okText={falOkText(fal.expiresOn)} busy={false} answer={null} disabled onCheck={() => {}} />
      ) : (
        <>
          {fal.lapsed && <p className="mt-3 text-xs leading-relaxed text-orange-900">{REGA_WORDS.falLapsed}</p>}
          <input
            className="mt-3 w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            dir="ltr"
            aria-label={REGA_WORDS.falTitle}
            value={number}
            disabled={!enabled || checking}
            maxLength={40}
            placeholder="مثال: 1100012345"
            onChange={(e) => { setNumber(e.target.value); setAnswer(null); }}
          />
          <RegaCheckRow name="fal" ok={false} okText="" busy={checking} answer={answer} disabled={!enabled} onCheck={check} />
        </>
      )}
    </div>
  );
}
