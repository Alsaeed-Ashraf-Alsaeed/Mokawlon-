// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState, useSyncExternalStore } from "react";
import { keepDigits } from "@/lib/digits";
import {
  CHANNELS,
  CHANNEL_DESCRIPTION,
  CHANNEL_LABEL,
  canMute,
  clearBidDefaults,
  MAX_BID_MESSAGE,
  prefsServerSnapshot,
  prefsSnapshot,
  readBidDefaults,
  readMuted,
  saveBidDefaults,
  saveMuted,
  subscribePrefs,
  type BidDefaults,
  type Materials,
  type NotificationChannel,
} from "@/lib/prefs";

/** `QuoteMaterials.label`, word for word. */
const MATERIALS_LABEL: Record<Materials, string> = {
  unspecified: "لم يحدد",
  included: "شامل المواد",
  excluded: "مصنعية فقط",
};

/**
 * Notification channels and quote defaults — both device-local, both restored
 * after mount rather than during render, because `localStorage` does not exist
 * on the server and reading it while rendering would mismatch the HTML the
 * server already sent.
 */
export function SettingsPanel() {
  // `useSyncExternalStore` rather than an effect: localStorage is an external
  // store, the server has no access to it, and this is the hook that lets the
  // server render defaults and the client swap in the stored values without a
  // hydration mismatch — or a setState during an effect.
  const version = useSyncExternalStore(
    subscribePrefs,
    prefsSnapshot,
    prefsServerSnapshot,
  );

  // `version` is 0 only on the server and during hydration, so this renders
  // defaults for exactly as long as the server did, then swaps once React
  // re-renders with the client snapshot. Keyed off the store rather than
  // `typeof window`, which is already true while hydrating and would mismatch.
  const ready = version > 0;
  const muted: Set<NotificationChannel> = ready ? readMuted() : new Set();
  const stored: BidDefaults = ready
    ? readBidDefaults()
    // Must match `DEFAULT_BIDS`: this is what the server renders and what the
    // client renders while hydrating, so a different number here is a
    // hydration mismatch as well as a wrong default.
    : { message: "", validDays: 0, materials: "unspecified" };

  function toggle(channel: NotificationChannel) {
    if (!canMute(channel)) return;
    const next = new Set(muted);
    if (next.has(channel)) next.delete(channel);
    else next.add(channel);
    saveMuted(next);
  }

  // The quote defaults are a form, as the app's «عرضي الافتراضي» page is: typed into a draft, stored on «حفظ».
  // Storing on every keystroke trimmed each one, so the field could never hold a space — or a second word.
  const [draft, setDraft] = useState<BidDefaults | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const bids = draft ?? stored;
  function edit(v: BidDefaults) {
    setDraft(v);
    setSaid(null);
  }
  function saveBids() {
    saveBidDefaults(bids);
    setDraft(null);
    setSaid("تم حفظ عرضك الافتراضي");
  }
  function clearBids() {
    clearBidDefaults();
    setDraft(null);
    setSaid("تم المسح");
  }

  return (
    <div className="flex flex-col gap-5" aria-busy={!ready}>
      <section className="card p-6">
        <h2 className="text-h3 font-bold">الإشعارات</h2>
        <ul className="mt-3 flex flex-col gap-1">
          {CHANNELS.map((c) => {
            const on = !muted.has(c);
            const locked = !canMute(c);
            return (
              <li key={c} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="font-medium">{CHANNEL_LABEL[c]}</p>
                  <p className="text-sm text-ink-faint">{CHANNEL_DESCRIPTION[c]}</p>
                  {locked && (
                    <p className="mt-0.5 text-xs text-ink-faint">
                      لا يمكن إيقاف الرسائل — شخص ينتظر ردك.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={CHANNEL_LABEL[c]}
                  disabled={locked}
                  onClick={() => toggle(c)}
                  className={`relative mt-1 h-6 w-11 shrink-0 rounded-full transition-colors duration-fast disabled:opacity-50 ${
                    on ? "bg-accent" : "bg-black/15"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 size-5 rounded-full bg-white transition-[inset-inline-start] duration-fast ${
                      on ? "start-[1.375rem]" : "start-0.5"
                    }`}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card p-6">
        <h2 className="text-h3 font-bold">عرضي الافتراضي</h2>
        <p className="mt-1 text-sm text-ink-faint leading-relaxed">
          ما تكتبه هنا يظهر جاهزًا في نموذج تقديم العروض، ويمكنك تعديله في كل مرة قبل الإرسال. السعر ومدة التنفيذ
          تبقى لكل مشروع على حدة.
        </p>

        <label className="mt-4 block">
          <span className="mb-1.5 block font-medium">رسالتك الافتراضية للعميل</span>
          <textarea
            value={bids.message}
            onChange={(e) => edit({ ...bids, message: e.target.value })}
            maxLength={MAX_BID_MESSAGE}
            rows={5}
            placeholder="خبرتك، وطريقة تنفيذك، وما يشمله السعر عادة"
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent leading-relaxed"
          />
          <span className="mt-1 block text-xs text-ink-faint tabular-nums">
            {bids.message.length} / {MAX_BID_MESSAGE}
          </span>
        </label>

        <label className="mt-4 block">
          <span className="mb-1.5 block font-medium">مدة سريان السعر الافتراضية</span>
          <span className="flex items-center gap-2">
            <input
              value={bids.validDays > 0 ? String(bids.validDays) : ""}
              onChange={(e) => edit({ ...bids, validDays: Number(keepDigits(e.target.value)) || 0 })}
              inputMode="numeric"
              maxLength={4}
              placeholder="اختياري"
              dir="ltr"
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent tabular-nums"
            />
            <span className="text-sm text-ink-faint">يوم</span>
          </span>
        </label>

        <div className="mt-4">
          <span className="mb-1.5 block font-medium">المواد</span>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(MATERIALS_LABEL) as Materials[]).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={bids.materials === m}
                onClick={() => edit({ ...bids, materials: m })}
                className={`rounded-pill px-3 py-1.5 text-sm transition-colors duration-fast ${
                  bids.materials === m ? "bg-accent text-white" : "bg-tint text-accent"
                }`}
              >
                {MATERIALS_LABEL[m]}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="button" onClick={saveBids} disabled={!ready} className="btn btn-primary px-5 py-2 text-sm disabled:opacity-50">
            حفظ
          </button>
          <button type="button" onClick={clearBids} disabled={!ready} className="text-sm text-ink-muted hover:text-ink">
            مسح الافتراضيات
          </button>
          {said && (
            <p role="status" className="text-sm text-accent">
              {said}
            </p>
          )}
        </div>
      </section>

      <p className="text-center text-xs text-ink-faint">
        هذه الإعدادات محفوظة على هذا الجهاز فقط، كما في التطبيق.
      </p>
    </div>
  );
}
