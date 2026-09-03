"use client";

import { useMemo, useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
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
    <div className="mt-6 flex flex-col gap-4">
      <section className="card p-4">
        <label htmlFor="area" className="block font-semibold">
          مساحة الدور (م²)
        </label>
        <input
          id="area"
          inputMode="numeric"
          autoComplete="off"
          value={area}
          onChange={(e) => setArea(e.target.value.replace(/\D/g, ""))}
          placeholder="مثال: 200"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "area-error" : undefined}
          className="mt-2 w-full rounded-card border border-line px-3 py-2.5 text-lg tabular-nums outline-none focus:border-accent"
        />
        {error && (
          <p id="area-error" role="alert" className="mt-2 text-sm text-red-600">
            {error}
          </p>
        )}

        <div className="mt-4 flex items-center justify-between">
          <span className="font-semibold">عدد الأدوار</span>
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

      <section className="card p-4">
        <h2 className="font-semibold">مرحلة التنفيذ</h2>
        <div className="mt-3 flex flex-col gap-2">
          {STAGE_ORDER.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStage(s)}
              aria-pressed={stage === s}
              className={`rounded-card border p-3 text-start transition-colors duration-fast ${
                stage === s ? "border-accent bg-tint" : "border-line hover:bg-tint/40"
              }`}
            >
              <span className="block font-semibold text-ink">{STAGE_LABEL[s]}</span>
              <span className="mt-0.5 block text-sm text-ink-muted">
                {STAGE_DESCRIPTION[s]}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="card p-4">
        <h2 className="font-semibold">المدينة</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {REGION_ORDER.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRegion(r)}
              aria-pressed={region === r}
              className={`rounded-pill px-3 py-1.5 text-sm transition-colors duration-fast ${
                region === r ? "bg-accent text-white" : "bg-tint text-accent"
              }`}
            >
              {REGION_LABEL[r]}
            </button>
          ))}
        </div>
      </section>

      {result ? (
        <section className="card p-4" aria-live="polite">
          <p className="text-sm text-ink-muted">
            التكلفة التقديرية لمساحة {formatSar(result.totalArea)} م² إجمالية
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-accent">
            {formatSar(result.low)} – {formatSar(result.high)}
            <span className="ms-2 text-base font-normal text-ink-muted">ريال</span>
          </p>
          <p className="mt-2 text-sm text-ink-muted tabular-nums">
            {formatSar(result.perSquareMetreLow)} – {formatSar(result.perSquareMetreHigh)} ريال
            للمتر المربع
          </p>
          {/* The range travels with the customer. This is the one place on the
              site a budget is a figure they have actually seen rather than one
              they were made to invent, which is why the request form asks for
              no budget of its own and only accepts one from here. */}
          <Link
            href={`/request-quote?min=${Math.round(result.low)}&max=${Math.round(result.high)}`}
            className="mt-4 block rounded-card bg-accent px-4 py-3 text-center font-semibold text-white transition-opacity duration-fast hover:opacity-90"
          >
            اطلب عرض سعر من مقاول
          </Link>
          <Link
            href="/contractors"
            className="mt-2 block rounded-card border border-accent px-4 py-3 text-center font-semibold text-accent transition-colors duration-fast hover:bg-tint"
          >
            تصفح المقاولين
          </Link>
        </section>
      ) : (
        <section className="rounded-card bg-tint p-6 text-center text-accent" aria-live="polite">
          أدخل مساحة الدور لعرض التكلفة التقديرية
        </section>
      )}

      <p className="text-center text-xs leading-relaxed text-ink-faint">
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
      className="size-9 rounded-full text-lg font-bold transition-colors duration-fast disabled:cursor-not-allowed disabled:bg-black/5 disabled:text-black/25 enabled:bg-tint enabled:text-accent"
    >
      {children}
    </button>
  );
}
