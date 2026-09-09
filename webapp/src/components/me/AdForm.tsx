// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { collection, doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { PLACES } from "@/lib/cities";
import { validateCity } from "@/lib/phone";
import { TRADES } from "@/lib/generated/services";
import {
  AD_LIMITS,
  AD_KIND_LABEL,
  type AdKind,
  type SponsoredAd,
} from "@/lib/models/sponsoredAd";
import { ACCEPTED, uploadPublicImage } from "@/lib/uploadImage";
import { riyadhStamp } from "@/lib/models/askedService";
import { MODERATOR_PHONES } from "@/lib/auth/moderators";
import { sponsoredAdSubmitted } from "@/lib/notifications/events";
import { notifyMany } from "@/lib/notifications/send";
import { BusyLabel } from "@/components/Busy";

/**
 * Publishing a sponsored announcement.
 *
 * Every ceiling below mirrors `_Limits` in `sponsored_ad_form_page.dart`, and
 * the rules enforce the same numbers. They must not drift: a form that accepts
 * more than the rules allow produces a publish that fails at the very last step
 * with nothing useful to say to the person who just typed it all.
 *
 * The write is deliberately minimal. `status` is pinned to `'pending'` — an ad
 * is born awaiting review, and the rules refuse anything else on create — and
 * `views`, `reviewNote`, `reviewedAt` and `reviewedBy` are **omitted entirely**
 * rather than sent as empty strings, because the rules check for their absence
 * (`!('views' in request.resource.data)`), not for their emptiness.
 *
 * ## Editing
 *
 * `existing` turns this into the edit form, which is the same form: the app has
 * had one since `my_sponsored_ads_page.dart` shipped, and the site had none —
 * so somebody who mistyped a price on the site could see it published and do
 * nothing but delete the ad and start again.
 *
 * An edit returns the ad to `pending`, which is not a choice: the rules only
 * let an author write an ad they own when the result is pending, because the
 * copy a moderator approved is the copy that may run. `publisherPhone` and
 * `date` are pinned by `serverOwnedOnUpdate`, so an edit can neither reassign
 * an ad nor backdate it to jump the queue — which is why they are carried from
 * the loaded copy rather than recomputed.
 */
export function AdForm({
  phone,
  publisherName,
  publisherImageUrl,
  existing,
}: {
  phone: string;
  publisherName: string;
  publisherImageUrl: string;
  /** The ad being edited, or undefined when publishing a new one. */
  existing?: SponsoredAd;
}) {
  const router = useRouter();

  const [kind, setKind] = useState<AdKind>(existing?.kind ?? "offering");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [details, setDetails] = useState(existing?.details ?? "");
  const [price, setPrice] = useState(existing?.price ?? "");
  const [location, setLocation] = useState(existing?.location ?? "");
  const [contactPhone, setContactPhone] = useState(
    existing?.contactPhone || phone,
  );
  const [services, setServices] = useState<string[]>(existing?.services ?? []);
  const [images, setImages] = useState<string[]>(existing?.images ?? []);

  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function addImages(files: FileList | null) {
    if (!files?.length) return;
    const room = AD_LIMITS.images - images.length;
    if (room <= 0) {
      setError(`الحد الأقصى ${AD_LIMITS.images} صور`);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const picked = Array.from(files).slice(0, room);
      const urls = await Promise.all(picked.map((f) => uploadPublicImage(f)));
      setImages((prev) => [...prev, ...urls.map((u) => u.url)]);
    } catch {
      setError("تعذر رفع الصورة، برجاء المحاولة مرة أخرى");
    } finally {
      setUploading(false);
    }
  }

  async function publish() {
    if (title.trim().length < 3) {
      setError("برجاء إدخال عنوان الإعلان");
      return;
    }
    if (!details.trim()) {
      setError("برجاء كتابة تفاصيل الإعلان");
      return;
    }
    // Checked against the vocabulary, not merely for emptiness: the `<select>`
    // was the only constraint, so any value that reached this state — a stale
    // bundle, a restored form, the sentinel this list used to offer — published
    // an ad filed under a city no filter returns.
    const cityError = validateCity(location, PLACES);
    if (cityError) {
      setError(cityError);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      // The document id is generated client-side so the write is a `set` on a
      // known path — an `addDoc` would need the collection to be listable, and
      // the id is never meaningful here the way a phone or a date is elsewhere.
      const id = existing?.id ?? doc(collection(db, "sponsoredAds")).id;
      // Riyadh, like every other date in this database — `isLive` reads
      // `expiresAt` back through `parseStamp`, which assumes that clock.
      const now = new Date();
      const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

      await setDoc(
        doc(db, "sponsoredAds", id),
        {
          title: title.trim(),
          details: details.trim(),
          kind,
          publisherPhone: phone,
          publisherName,
          publisherImageUrl,
          contactPhone: contactPhone.trim(),
          location,
          services,
          price: price.trim(),
          images,
          // Pinned by `serverOwnedOnUpdate` — an edit may not backdate an ad
          // to jump the queue, so the original stamp is carried, not remade.
          date: existing?.date ?? riyadhStamp(now),
          // The run restarts from the decision, not from the first submission:
          // an ad that waited in the queue should not be shorter for it.
          expiresAt: riyadhStamp(expires),
          isActive: true,
          // Pinned. The rules refuse any other value on create, and on an
          // author's update they refuse anything BUT this — the copy a
          // moderator approved is the copy that may run.
          status: "pending",
          // views / reviewNote / reviewedAt / reviewedBy are intentionally not
          // written on create: the rules require their *absence*, not an empty
          // value. A merge leaves whatever the stored ad already carries.
        },
        // Merged on an edit so the view counter and the previous decision are
        // not wiped by a form that never loaded them.
        existing ? { merge: true } : {},
      );

      // The review queue's doorbell. Without it an admin has to *remember* to
      // open the panel, and an ad published on a Friday sits unseen until they
      // do — which, from the author's side, is indistinguishable from a
      // refusal. An admin publishing their own ad is excluded by `notifyMany`,
      // which drops the actor.
      // Rings for a resubmission too, and should: an edited ad is back in the
      // queue and nobody has been told to look at it.
      void notifyMany(
        MODERATOR_PHONES,
        sponsoredAdSubmitted({
          adId: id,
          title: title.trim(),
          publisherName,
          publisherPhone: phone,
        }),
      );

      router.replace("/me/ads");
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      setError(
        code === "permission-denied"
          ? "تعذر النشر: تأكد من أنك مسجل الدخول وأن البيانات ضمن الحدود المسموحة"
          : "تعذر النشر، برجاء المحاولة مرة أخرى",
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
        if (busy || uploading) return;
        void publish();
      }}
      className="flex flex-col gap-5"
    >
      <section className="card p-6">
        <span className="mb-2 block font-semibold">نوع الإعلان</span>
        <div className="flex gap-2">
          {(["offering", "seeking"] as AdKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              aria-pressed={kind === k}
              className={`flex-1 rounded-card border px-4 py-3 text-sm font-medium transition-colors duration-fast ${
                kind === k ? "border-accent bg-tint text-accent" : "border-line text-ink-muted"
              }`}
            >
              {AD_KIND_LABEL[k]}
            </button>
          ))}
        </div>

        <label className="mt-4 block">
          <span className="mb-1.5 block font-medium">العنوان</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={AD_LIMITS.title}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
          />
          <span className="mt-1 block text-xs text-ink-faint tabular-nums">
            {title.length} / {AD_LIMITS.title}
          </span>
        </label>

        <label className="mt-4 block">
          <span className="mb-1.5 block font-medium">التفاصيل</span>
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={AD_LIMITS.details}
            rows={6}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent leading-relaxed"
          />
          <span className="mt-1 block text-xs text-ink-faint tabular-nums">
            {details.length} / {AD_LIMITS.details}
          </span>
        </label>

        <label className="mt-4 block">
          <span className="mb-1.5 block font-medium">السعر (اختياري)</span>
          <input
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            maxLength={AD_LIMITS.price}
            placeholder="مثال: 5000 ريال أو قابل للتفاوض"
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
          />
        </label>

        <label className="mt-4 block">
          <span className="mb-1.5 block font-medium">المدينة</span>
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
        </label>

        <label className="mt-4 block">
          <span className="mb-1.5 block font-medium">رقم التواصل</span>
          <input
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            maxLength={AD_LIMITS.contactPhone}
            dir="ltr"
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent tabular-nums"
          />
        </label>
      </section>

      <section className="card p-6">
        <h2 className="text-h3 font-bold">
          التخصصات{" "}
          <span className="text-sm font-normal text-ink-faint">
            (حتى {AD_LIMITS.services})
          </span>
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {TRADES.map((t) => {
            const on = services.includes(t.label);
            const full = services.length >= AD_LIMITS.services && !on;
            return (
              <button
                key={t.label}
                type="button"
                disabled={full}
                onClick={() =>
                  setServices((s) =>
                    s.includes(t.label) ? s.filter((x) => x !== t.label) : [...s, t.label],
                  )
                }
                aria-pressed={on}
                className={`rounded-pill px-3 py-1.5 text-sm transition-colors duration-fast disabled:opacity-40 ${
                  on ? "bg-accent text-white" : "bg-tint text-accent"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="card p-6">
        <h2 className="text-h3 font-bold">
          الصور{" "}
          <span className="text-sm font-normal text-ink-faint">
            (حتى {AD_LIMITS.images})
          </span>
        </h2>

        {images.length > 0 && (
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {images.map((src, i) => (
              <li key={src} className="relative">
                <Image
                  src={src}
                  alt=""
                  width={160}
                  height={160}
                  className="aspect-square w-full rounded-lg bg-tint object-cover"
                />
                <button
                  type="button"
                  onClick={() => setImages((p) => p.filter((_, j) => j !== i))}
                  aria-label="حذف الصورة"
                  className="absolute end-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-xs text-white"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}

        {images.length < AD_LIMITS.images && (
          <label className="btn btn-outline mt-3 cursor-pointer px-4 py-2 text-sm">
            {uploading ? "جاري الرفع..." : "إضافة صورة"}
            <input
              type="file"
              accept={ACCEPTED}
              multiple
              hidden
              disabled={uploading}
              onChange={(e) => {
                addImages(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </section>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <p className="text-sm text-ink-faint">
        يُراجَع الإعلان قبل نشره. ستجده في «إعلاناتي الممولة» بحالة «قيد المراجعة».
      </p>

      <button
        type="submit"
        disabled={busy || uploading}
        className="btn btn-primary disabled:opacity-60"
      >
        <BusyLabel busy={busy} busyText="جارٍ النشر…">نشر الإعلان</BusyLabel>
      </button>
    </form>
  );
}
