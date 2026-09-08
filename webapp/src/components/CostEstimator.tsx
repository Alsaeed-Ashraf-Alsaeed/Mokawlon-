// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useMemo, useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { keepDigits } from "@/lib/digits";
import {
  estimate,
  formatSar,
  MAX_AREA,
  MAX_FLOORS,
  MIN_AREA,
  REGION_LABEL,
  REGION_ORDER,
  STAGE_DESCRIPTION,
  STAGE_LABEL,
  STAGE_ORDER,
  type BuildStage,
  type CostRegion,
} from "@/lib/buildCost";

/**
 * حاسبة تكلفة البناء, ported from `cost_estimator_page.dart`.
 *
 * The Dart recalculates on every keystroke through a controller listener; the
 * same behaviour falls out of deriving the estimate during render.
 *
 * The input is digits-only in the app (`FilteringTextInputFormatter.digitsOnly`),
 * which is what guarantees `double.tryParse` there can never see "NaN" or a
 * decimal point. `inputMode="numeric"` plus the strip below reproduces that —
 * and `estimate()` re-checks finiteness anyway, because the invariant should not
 * live in a text field.
 */
export function CostEstimator() {
  const [area, setArea] = useState("");
  const [floors, setFloors] = useState(1);
  const [stage, setStage] = useState<BuildStage>("turnkey");
  const [region, setRegion] = useState<CostRegion>("riyadh");

  const trimmed = area.trim();
  const parsed = trimmed === "" ? null : Number(trimmed);

  const result = useMemo(() => {
    if (parsed === null) return null;
    return estimate({ areaPerFloor: parsed, floors, stage, region });
  }, [parsed, floors, stage, region]);

  // Three branches, in the order the Dart evaluates them: empty shows the
  // placeholder with no error; out of range shows the error AND the
  // placeholder; valid shows the result.
  const error =
    trimmed !== "" && result === null
      ? `أدخل مساحة بين ${MIN_AREA} و ${MAX_AREA} م²`
      : null;

  return (
    <div className="flex flex-col gap-5">
      <section className="panel p-6">
        <label htmlFor="area" className="block font-bold">
          مساحة الدور (م²)
        </label>
        <input
          id="area"
          inputMode="numeric"
          autoComplete="off"
          value={area}
          onChange={(e) => setArea(keepDigits(e.target.value))}
          placeholder="مثال: 200"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "area-error" : undefined}
          className="mt-3 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-xl font-bold tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
        />
        {error && (
          <p id="area-error" role="alert" className="mt-2 text-sm text-red-600">
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-line/60 pt-5">
          <span className="font-bold">عدد الأدوار</span>
          <div className="flex items-center gap-3">
            <Step onClick={() => setFloors((f) => f - 1)} disabled={floors <= 1} label="تقليل">
              −
            </Step>
            <span className="w-6 text-center text-lg font-bold tabular-nums">{floors}</span>
            <Step
              onClick={() => setFloors((f) => f + 1)}
              disabled={floors >= MAX_FLOORS}
              label="زيادة"
            >
              +
            </Step>
          </div>
        </div>
      </section>

      <section className="panel p-6">
        <h2 className="text-h3 font-bold">مرحلة التنفيذ</h2>
        <div className="mt-4 flex flex-col gap-2.5">
          {STAGE_ORDER.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStage(s)}
              aria-pressed={stage === s}
              className={`rounded-2xl border p-4 text-start transition-colors duration-fast ${
                stage === s
                  ? "border-accent bg-accent-soft ring-1 ring-accent/20"
                  : "border-line hover:border-accent/40 hover:bg-ground"
              }`}
            >
              <span className="block font-bold text-ink">{STAGE_LABEL[s]}</span>
              <span className="mt-1 block text-sm leading-relaxed text-ink-muted">
                {STAGE_DESCRIPTION[s]}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="panel p-6">
        <h2 className="text-h3 font-bold">المدينة</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {REGION_ORDER.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRegion(r)}
              aria-pressed={region === r}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors duration-fast ${
                region === r
                  ? "bg-accent text-white"
                  : "bg-accent-soft text-accent hover:bg-tint"
              }`}
            >
              {REGION_LABEL[r]}
            </button>
          ))}
        </div>
      </section>

      {result ? (
        <section className="panel band-deep p-7" aria-live="polite">
          <p className="text-sm text-white/60">
            التكلفة التقديرية لمساحة {formatSar(result.totalArea)} م² إجمالية
          </p>
          <p className="mt-2 text-h2 font-extrabold tabular-nums text-white">
            {formatSar(result.low)} – {formatSar(result.high)}
            <span className="ms-2 text-lg font-normal text-white/60">ريال</span>
          </p>
          <p className="mt-2 text-sm tabular-nums text-white/60">
            {formatSar(result.perSquareMetreLow)} – {formatSar(result.perSquareMetreHigh)} ريال
            للمتر المربع
          </p>
          {/* The range travels with the customer. This is the one place on the
              site a budget is a figure they have actually seen rather than one
              they were made to invent, which is why the request form asks for
              no budget of its own and only accepts one from here. */}
          <Link
            href={`/request-quote?min=${Math.round(result.low)}&max=${Math.round(result.high)}`}
            className="btn mt-6 w-full bg-white text-accent-strong hover:bg-tint"
          >
            اطلب عرض سعر من مقاول
          </Link>
          <Link
            href="/contractors"
            className="btn mt-2.5 w-full border border-white/25 text-white hover:border-white/60 hover:bg-white/10"
          >
            تصفح المقاولين
          </Link>
        </section>
      ) : (
        <section className="rounded-panel border border-dashed border-accent/35 bg-accent-soft p-8 text-center font-medium text-accent" aria-live="polite">
          أدخل مساحة الدور لعرض التكلفة التقديرية
        </section>
      )}

      <p className="text-xs leading-relaxed text-ink-faint">
        هذه تقديرات استرشادية مبنية على متوسطات السوق السعودي وليست عرض سعر.
        التكلفة الفعلية تختلف حسب المواصفات والموقع وأسعار المواد وقت التنفيذ.
      </p>
    </div>
  );
}

function Step({
  onClick,
  disabled,
  label,
  children,
}: {
  onClick: () => void;
  disabled: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="size-10 rounded-full text-lg font-bold transition-colors duration-fast disabled:cursor-not-allowed disabled:bg-black/5 disabled:text-black/25 enabled:bg-accent-soft enabled:text-accent enabled:hover:bg-tint"
    >
      {children}
    </button>
  );
}
