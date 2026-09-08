// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Publishing a listing in سوق المواد — the last create the site was missing.
 *
 * `/me/goods` listed what you had published and pointed its empty state at
 * `/marketplace`, which is a browse surface: the one page about your own
 * listings had no way to make one, and the availability toggle the app carries
 * had no web half either. `addNewGood2` and `updateGoodAvailability` in
 * `users_firestore.dart` are the two writes this mirrors.
 *
 * ## Why the id is the date
 *
 * `users/{me}/goods/{date}`, exactly as the app writes it — the document id is
 * the creation stamp, which is also the field the marketplace orders by and the
 * half of `sellerPhone|date` that addresses a listing from a shortlist or a
 * sitemap. Editing keeps the original id, so a saved or linked listing does not
 * become a dead URL the moment its price changes.
 *
 * ## `price` is a string, and that is not an oversight
 *
 * Production documents hold both numbers and free text — "قابل للتفاوض",
 * "٥٠٠٠ ريال". Parsing it eagerly used to take the whole goods page down. The
 * rules type it as a string (`isString('price', 40)`) and so does this form.
 *
 * `wasLargeEquipment` is a **bool** and must stay one: it is the marketplace's
 * server-side equality filter, so a string there is a listing no query returns.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { PLACES } from "@/lib/cities";
import { validateCity } from "@/lib/phone";
import { ImagePicker } from "@/components/ImagePicker";
import { riyadhStamp } from "@/lib/models/askedService";
import { BusyLabel } from "@/components/Busy";
import type { GoodModel } from "@/lib/models/good";

/** Mirrors the `goods` rule: name 200, comment 4000, price 40, one image URL
 *  at 800. The form must not accept more than the rules allow, or a publish
 *  fails at the last step with nothing useful to say. */
const LIMITS = { name: 200, comment: 4000, price: 40, images: 1 } as const;

export function GoodForm({
  phone,
  sellerName,
  existing,
}: {
  phone: string;
  sellerName: string;
  /** Editing keeps the original document id — see the note above. */
  existing?: GoodModel | null;
}) {
  const router = useRouter();

  const [name, setName] = useState(existing?.name ?? "");
  const [comment, setComment] = useState(existing?.comment ?? "");
  const [price, setPrice] = useState(existing?.price ?? "");
  const [location, setLocation] = useState(existing?.location ?? "");
  const [contactPhone, setContactPhone] = useState(existing?.phone || phone);
  const [wasLargeEquipment, setWasLargeEquipment] = useState(
    existing?.wasLargeEquipment ?? false,
  );
  const [images, setImages] = useState<string[]>(
    existing?.imagesUrl ? [existing.imagesUrl] : [],
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function publish() {
    if (name.trim().length < 3) {
      setError("برجاء إدخال اسم المادة أو المعدة");
      return;
    }
    if (!comment.trim()) {
      setError("برجاء كتابة وصف الإعلان");
      return;
    }
    // Checked against the vocabulary, not merely for emptiness — a value that
    // is not a known place publishes a listing no city filter returns.
    const cityError = validateCity(location, PLACES);
    if (cityError) {
      setError(cityError);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const id = existing?.date || riyadhStamp();
      await setDoc(
        doc(db, "users", phone, "goods", id),
        {
          name: name.trim().slice(0, LIMITS.name),
          comment: comment.trim().slice(0, LIMITS.comment),
          price: price.trim().slice(0, LIMITS.price),
          location,
          imagesUrl: images[0] ?? "",
          phone: contactPhone.trim(),
          user: sellerName,
          wasLargeEquipment,
          isAvailable: existing?.isAvailable ?? true,
          date: id,
        },
        { merge: true },
      );
      router.push("/me/goods");
      router.refresh();
    } catch {
      setError("تعذر نشر الإعلان. تأكد من تسجيل دخولك وحاول مرة أخرى.");
      setBusy(false);
    }
  }

  const field =
    "w-full rounded-xl border border-line bg-card px-4 py-3 text-[15px] outline-none focus:border-accent";
  const label = "block text-sm font-medium text-ink-muted";

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        publish();
      }}
    >
      <div>
        <label className={label} htmlFor="good-name">
          اسم المادة أو المعدة
        </label>
        <input
          id="good-name"
          required
          maxLength={LIMITS.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="مثال: حديد تسليح 16 مم"
          className={`${field} mt-1.5`}
        />
      </div>

      <div>
        <label className={label} htmlFor="good-comment">
          الوصف
        </label>
        <textarea
          id="good-comment"
          required
          rows={5}
          maxLength={LIMITS.comment}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="الكمية، الحالة، مكان الاستلام، وأي شيء يهم المشتري."
          className={`${field} mt-1.5 resize-y`}
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="good-price">
            السعر
          </label>
          <input
            id="good-price"
            maxLength={LIMITS.price}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="مثال: 3200 ريال — أو «قابل للتفاوض»"
            className={`${field} mt-1.5`}
          />
        </div>

        <div>
          <label className={label} htmlFor="good-city">
            المدينة
          </label>
          <select
            id="good-city"
            required
            value={location ?? ""}
            onChange={(e) => setLocation(e.target.value)}
            className={`${field} mt-1.5`}
          >
            <option value="">اختر المدينة</option>
            {PLACES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={label} htmlFor="good-phone">
            رقم التواصل
          </label>
          <input
            id="good-phone"
            inputMode="tel"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            className={`${field} mt-1.5`}
          />
        </div>

        <div className="flex items-end">
          <label className="flex items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={wasLargeEquipment}
              onChange={(e) => setWasLargeEquipment(e.target.checked)}
              className="size-4 accent-[var(--accent)]"
            />
            معدة ثقيلة (وليست مادة)
          </label>
        </div>
      </div>

      <div>
        <p className={label}>صورة الإعلان</p>
        <div className="mt-1.5">
          <ImagePicker
            value={images}
            onChange={setImages}
            max={LIMITS.images}
            hint="صورة واحدة توضح المادة أو المعدة."
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}

      <div>
        <button type="submit" disabled={busy} className="btn btn-primary px-7">
          <BusyLabel busy={busy}>
            {existing ? "حفظ التعديلات" : "انشر الإعلان"}
          </BusyLabel>
        </button>
      </div>
    </form>
  );
}
