// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { PLACES } from "@/lib/cities";
import { TRADES } from "@/lib/generated/services";
import { validateCity, validateName } from "@/lib/phone";
import { completenessOf } from "@/lib/models/completeness";
import { userFromJson, type UserModel } from "@/lib/models/user";
import { Reveal } from "@/components/motion/Reveal";
import { BusyLabel } from "@/components/Busy";

/**
 * Editing your own profile.
 *
 * Writes through the **client** SDK rather than a server action, and that is
 * the point: `firestore.rules` says `allow update: if isOwner(phone) && …`, so
 * the database itself checks that the caller owns this document and that every
 * field is the right shape and length. A server action on the Admin SDK would
 * bypass all of that and leave the only ownership check in application code.
 *
 * The fields offered are exactly the ones the rules permit a client to author.
 * `verificationStatus`, `verifiedAt` and `verificationNote` are server-owned and
 * are never sent — a write touching them is refused, which is precisely what
 * makes the verified badge worth anything.
 */
export function ProfileEditor({ initial }: { initial: Record<string, unknown> }) {
  const user: UserModel = userFromJson(initial, initial.phone as string);

  const [name, setName] = useState(user.name);
  const [location, setLocation] = useState(user.location);
  const [aboutMe, setAboutMe] = useState(user.aboutMe);
  const [hourlyRate, setHourlyRate] = useState(user.hourlyRate);
  const [isAvailable, setIsAvailable] = useState(user.isAvailable);
  const [services, setServices] = useState<string[]>(user.services);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // A company account is the one that carries a commercial registration, which
  // is what switches the name field's label and its empty-state message.
  const isCompany = user.serial.trim().length > 0;

  const completeness = completenessOf({
    ...user,
    name,
    location,
    aboutMe,
    hourlyRate,
    services,
  });

  function toggleService(label: string) {
    setServices((s) =>
      s.includes(label) ? s.filter((x) => x !== label) : [...s, label],
    );
  }

  async function save() {
    const nameError = validateName(name, isCompany);
    const cityError = validateCity(location, PLACES);
    if (nameError || cityError) {
      setError(nameError ?? cityError);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await updateDoc(doc(db, "users", user.phone), {
        name: name.trim(),
        location: location.trim(),
        aboutMe: aboutMe.trim(),
        hourlyRate: hourlyRate.trim(),
        isAvailable,
        services,
      });
      setSaved(true);
    } catch (e) {
      // permission-denied here is almost always a shape the rules refuse — a
      // field too long, a value of the wrong type — or a session that has
      // expired. Both are actionable, so say which rather than "went wrong".
      const code = (e as { code?: string }).code ?? "";
      setError(
        code === "permission-denied"
          ? "تعذر الحفظ: تأكد من صحة البيانات وأنك مسجل الدخول بهذا الرقم"
          : "تعذر الحفظ، برجاء المحاولة مرة أخرى",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    /* A real <form> so Enter and the mobile keyboard's Go key submit. Every
     * form on this site was a stack of type="button" controls until this was
     * fixed; ChatRoom was the only one that already used one. */
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        void save();
      }}
      className="flex flex-col gap-5"
    >
      {!user.wasCustomer && (
        <Reveal>
          <section className="card p-6">
            <div className="flex items-baseline justify-between">
              <h2 className="text-h3 font-bold">اكتمال الملف</h2>
              <span className="text-2xl font-extrabold tabular-nums text-accent">
                {completeness.percent}%
              </span>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-tint"
              role="progressbar"
              aria-valuenow={completeness.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="اكتمال الملف"
            >
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-slow"
                style={{ width: `${completeness.percent}%` }}
              />
            </div>
            {completeness.gaps.length > 0 && (
              <ul className="mt-3 flex flex-col gap-2">
                {completeness.gaps.map((g) => (
                  <li key={g.label} className="text-sm">
                    <span className="font-medium">{g.label}</span>
                    <span className="block text-ink-faint">{g.why}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </Reveal>
      )}

      <section className="card p-6">
        <Field label={isCompany ? "اسم المنشأة" : "الاسم"}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
          />
        </Field>

        <Field label="المدينة">
          <select
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
          >
            <option value="">اختر المدينة</option>
            {PLACES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>

        {!user.wasCustomer && (
          <Field label="سعر ساعة العمل">
            <input
              value={hourlyRate}
              onChange={(e) => setHourlyRate(e.target.value)}
              maxLength={40}
              placeholder="مثال: 150 ريال"
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
          </Field>
        )}

        <Field label="نبذة">
          <textarea
            value={aboutMe}
            onChange={(e) => setAboutMe(e.target.value)}
            maxLength={2000}
            rows={5}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent leading-relaxed"
          />
          <span className="mt-1 block text-xs text-ink-faint tabular-nums">
            {aboutMe.length} / 2000
          </span>
        </Field>

        {!user.wasCustomer && (
          <label className="mt-4 flex items-center gap-2">
            <input
              type="checkbox"
              checked={isAvailable}
              onChange={(e) => setIsAvailable(e.target.checked)}
              className="size-4"
            />
            <span>متاح لاستقبال أعمال جديدة</span>
          </label>
        )}
      </section>

      {!user.wasCustomer && (
        <section className="card p-6">
          <h2 className="text-h3 font-bold">التخصصات</h2>
          <p className="mt-1 text-sm text-ink-faint">
            بدون تخصصات لن تظهر في نتائج العملاء.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {TRADES.map((t) => {
              const on = services.includes(t.label);
              return (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => toggleService(t.label)}
                  aria-pressed={on}
                  className={`rounded-pill px-3 py-1.5 text-sm transition-colors duration-fast ${
                    on ? "bg-accent text-white" : "bg-tint text-accent"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {saved && <p className="text-sm text-accent">تم الحفظ</p>}

      <button
        type="submit"
        disabled={busy}
        className="btn btn-primary disabled:opacity-60"
      >
        <BusyLabel busy={busy} busyText="جارٍ الحفظ…">حفظ التغييرات</BusyLabel>
      </button>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mt-4 block first:mt-0">
      <span className="mb-1.5 block font-medium">{label}</span>
      {children}
    </label>
  );
}
