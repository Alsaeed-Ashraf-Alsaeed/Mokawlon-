// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { MotionConfig, motion } from "motion/react";
import { PLACES } from "@/lib/cities";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { validateCity } from "@/lib/phone";
import { toLatinDigits } from "@/lib/digits";
import { TRADES } from "@/lib/generated/services";
import {
  AD_LIMITS,
  adTextRefusal,
  type AdKind,
  type SponsoredAd,
} from "@/lib/models/sponsoredAd";
import { ACCEPTED } from "@/lib/imageAccept";
import { UploadRefused } from "@/lib/uploadRefused";
import { SendButton, sendPhase } from "./SendButton";
import { SEND_TERMS, SENT_FACE, SENT_TOAST, editToast } from "@/lib/models/sendWords";
import { toast } from "@/components/ui/toastStore";
import { UploadWaitLine } from "@/components/UploadWaitLine";
import { UPLOAD_WAIT, useUploadWait } from "@/lib/uploadWait";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { CONTACT_HINT_NEW_BACKEND } from "@/lib/contactHint";
import { loadAdFormEngine } from "./adFormChoice";
import { AdErrorBanner, AdIntro, AdPreview, CoverPicker } from "./AdFormParts";
import {
  AD_FIELD,
  AD_KIND_FORM_LABEL,
  AD_PLACEHOLDER,
  coverPickerShown,
  previewCard,
  promoteCover,
} from "@/lib/models/adFormWords";
import { parseStamp } from "@/lib/models/askedService";
import { SPRING } from "@/lib/motion";
import { PUBLISH_FAILED, UPLOAD_FAILED, type AdFields, type AdOwner } from "./adFormEngine";

/**
 * Publishing a sponsored announcement.
 *
 * Every ceiling below mirrors `_Limits` in `sponsored_ad_form_page.dart`, and
 * the rules enforce the same numbers. They must not drift: a form that accepts
 * more than the rules allow produces a publish that fails at the very last step
 * with nothing useful to say to the person who just typed it all.
 *
 * What a publish writes is the build's engine's (`./adFormChoice`, W-5b):
 * Firebase's document, born pending with the rules' omissions and rung to the
 * moderators (`./firebaseAdFormEngine`, where its reasons moved), or the new
 * backend's I3, drafted as the app's API build drafts it, the moderators told
 * by the database (`./apiAdFormEngine`).
 *
 * ## Editing
 *
 * `existing` turns this into the edit form, which is the same form: the app has
 * had one since `my_sponsored_ads_page.dart` shipped, and the site had none —
 * so somebody who mistyped a price on the site could see it published and do
 * nothing but delete the ad and start again.
 *
 * An edit returns the ad to `pending`, which is not a choice: on Firebase the
 * rules only let an author write an ad they own when the result is pending, and
 * the new backend's I4 sends it back to review, because the copy a moderator
 * approved is the copy that may run. On the new backend each photo is sent back
 * as the upload behind it (`existingUploads`, by address), or kept by its
 * address when the migration carried it over with none.
 *
 * ## The contact number
 *
 * The field starts as the app's does (`_contact` in
 * `sponsored_ad_form_page.dart`): the ad's own number on an edit, empty
 * otherwise, never the publisher's login number. On the new backend an advert
 * with none shows no call button (0100's note, the owner's decision BC), so a
 * field filled with the login number would publish it by a save that typed
 * nothing (the W-5b review's F1). On Firebase the app's ad page dials the
 * publisher for an empty number (callablePhone); the site's own /ads/[id] draws
 * no call button for it, as it already does for the ads the app posts with the
 * field empty.
 */
/** Every box of the form, one look (the site's field). */
const FIELD =
  "w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent";

export function AdForm({
  owner,
  existing,
  existingUploads,
}: {
  /** Firebase's snapshot of the publisher, written into the ad; none on the new backend. */
  owner: AdOwner | null;
  /** The ad being edited, or undefined when publishing a new one. */
  existing?: SponsoredAd;
  /** On the new backend, the upload behind each of the edited ad's photos, by its address. */
  existingUploads?: Record<string, string>;
}) {
  const router = useRouter();

  const [kind, setKind] = useState<AdKind>(existing?.kind ?? "offering");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [details, setDetails] = useState(existing?.details ?? "");
  const [price, setPrice] = useState(existing?.price ?? "");
  const [location, setLocation] = useState(existing?.location ?? "");
  const [contactPhone, setContactPhone] = useState(existing?.contactPhone ?? "");
  const [services, setServices] = useState<string[]>(existing?.services ?? []);
  const [photos, setPhotos] = useState<AdFields["photos"]>(
    (existing?.images ?? []).map((url) => ({ url, uploadId: existingUploads?.[url] ?? null })),
  );

  const [busy, setBusy] = useState(false);
  /** In: the ✓ stays while «إعلاناتي الممولة» opens, and the form takes no second send. */
  const [sent, setSent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** How many times a send was refused: each says its sentence in the banner at the top again (`_say`). */
  const [said, setSaid] = useState(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  /** Photos still uploading (the app's 10875792): the send reads «جارٍ رفع الصور…», and a tap meanwhile is held. */
  const wait = useUploadWait();
  const uploadingNow = wait.reporter("photos");

  /** `_say`: the sentence in the banner at the top of the form, which is brought into view each time. */
  function say(sentence: string) {
    setError(sentence);
    setSaid((n) => n + 1);
  }

  async function addImages(files: FileList | null) {
    if (!files?.length) return;
    const room = AD_LIMITS.images - photos.length;
    if (room <= 0) {
      setPhotoError(`الحد الأقصى ${AD_LIMITS.images} صور`);
      return;
    }
    // Copied before anything is awaited: the input is cleared as soon as it hands the files over, and the FileList it
    // handed is the live one, so read after an await it is empty and nothing is sent.
    const picked = Array.from(files).slice(0, room);
    setUploading(true);
    uploadingNow(picked.length);
    setPhotoError(null);
    try {
      const engine = await loadAdFormEngine();
      const sent = await Promise.all(picked.map((f) => engine.upload(f)));
      setPhotos((prev) => [...prev, ...sent]);
    } catch (e) {
      setPhotoError(e instanceof UploadRefused ? e.message : UPLOAD_FAILED);
    } finally {
      setUploading(false);
      uploadingNow(0);
    }
  }

  async function publish() {
    // sponsored_ad_form_page.dart's `_validate`, in its order and its words: the title, the details, the filter,
    // then the city.
    if (title.trim().length < 5) {
      say("اكتب عنوانًا واضحًا للإعلان");
      return;
    }
    if (details.trim().length < 20) {
      say("اكتب تفاصيل الإعلان — 20 حرفًا على الأقل");
      return;
    }
    const obscene = adTextRefusal({ title, details, price });
    if (obscene) {
      say(obscene);
      return;
    }
    // Checked against the vocabulary, not merely for emptiness: the `<select>`
    // was the only constraint, so any value that reached this state — a stale
    // bundle, a restored form, the sentinel this list used to offer — published
    // an ad filed under a city no filter returns. None is the app's «not tied to one city» (`SponsoredAd.location`):
    // a supplier who delivers Kingdom-wide. A set city must be a real place.
    const cityError = location.trim() ? validateCity(location, PLACES) : null;
    if (cityError) {
      say(cityError);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const fields: AdFields = { kind, title, details, price, location, contactPhone, services, photos };
      const engine = await loadAdFormEngine();
      const done = existing
        ? await engine.resubmit(existing, fields, owner)
        : await engine.publish(fields, owner);
      if (done.ok) {
        // What became of it, in the site's toast as the app's showDoneToast (sponsored_ad_form_page.dart): a new ad's own
        // line; an edit's the cubit's — back into review, or, nothing changed, kept as it was (R22-W13-1).
        toast(existing ? editToast("advert", done) : SENT_TOAST.advert);
        setSent(true);
        router.replace("/me/ads");
      } else say(done.message);
    } catch {
      say(PUBLISH_FAILED);
    } finally {
      setBusy(false);
    }
  }

  // The home page's card, drawn from what the form holds now (`_previewAd`): the name the build's strip prints, the
  // edit's own posting time, none yet for a new ad.
  const card = previewCard(
    { kind, title, price, location, services, photos },
    { publisher: owner?.name ?? null, postedAt: existing ? parseStamp(existing.date) : null, href: "/me/ads" },
  );

  return (
    /* A real <form> so Enter and the mobile keyboard's Go key submit. Every
     * form on this site was a stack of type="button" controls until this was
     * fixed; ChatRoom was the only one that already used one. */
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || sent) return;
        // A photo joins the ad only once its upload is done, so a send now would go without it
        // (sponsored_ad_form_page.dart's _submit): nothing is sent, and the line under the send says to wait.
        if (wait.holds()) return;
        void publish();
      }}
      className="flex flex-col gap-5"
    >
      {/* The app's order (sponsored_ad_form_page.dart's build): the intro, the banner a refusal is said in, the kind,
          the title, the details, the trades, the city, the price, the photos, the live preview and its cover picker,
          then the send and the line under it. */}
      <AdIntro />
      <AdErrorBanner message={error} said={said} />

      <section className="card p-6">
        <span className="block font-medium">{AD_FIELD.kind.label}</span>
        <MotionConfig reducedMotion="user">
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            {(["offering", "seeking"] as AdKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                disabled={busy}
                aria-pressed={kind === k}
                className={`relative isolate flex flex-col items-center gap-1.5 rounded-card border px-3 py-3.5 text-sm transition-[color,border-color,transform] duration-fast ease-[var(--ease-emphasized)] active:scale-[0.98] ${
                  kind === k ? "border-accent font-bold text-accent" : "border-line text-ink-muted hover:border-accent/40"
                }`}
              >
                {kind === k && (
                  <motion.span
                    layoutId="ad-kind"
                    transition={SPRING.snappy}
                    aria-hidden="true"
                    className="absolute inset-0 -z-10 rounded-[inherit] bg-tint"
                  />
                )}
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  {k === "offering" ? (
                    <path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L4 16.8V20h3.2l5.3-5.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6z" />
                  ) : (
                    <>
                      <circle cx="11" cy="11" r="6.5" />
                      <path d="M20 20l-4.2-4.2" />
                    </>
                  )}
                </svg>
                {AD_KIND_FORM_LABEL[k]}
              </button>
            ))}
          </div>
        </MotionConfig>

        <div className="mt-5">
          <label htmlFor="ad-title" className="block font-medium">{AD_FIELD.title.label}</label>
          <span id="ad-title-hint" className="mt-0.5 block text-xs text-ink-faint">{AD_FIELD.title.hint}</span>
          <input
            id="ad-title"
            aria-describedby="ad-title-hint"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={AD_LIMITS.title}
            placeholder={AD_PLACEHOLDER.title[kind]}
            disabled={busy}
            className={`mt-2 ${FIELD}`}
          />
          <span className="mt-1 block text-xs text-ink-faint tabular-nums">
            {title.length} / {AD_LIMITS.title}
          </span>
        </div>

        <div className="mt-5">
          <label htmlFor="ad-details" className="block font-medium">{AD_FIELD.details.label}</label>
          <textarea
            id="ad-details"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={AD_LIMITS.details}
            rows={7}
            placeholder={AD_PLACEHOLDER.details}
            disabled={busy}
            className={`mt-2 leading-relaxed ${FIELD}`}
          />
          <span className="mt-1 block text-xs text-ink-faint tabular-nums">
            {details.length} / {AD_LIMITS.details}
          </span>
        </div>
      </section>

      <section className="card p-6">
        <h2 className="text-h3 font-bold">{AD_FIELD.trades.label}</h2>
        <p className="mt-0.5 text-xs text-ink-faint">{AD_FIELD.trades.hint}</p>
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
                className={`rounded-pill px-3 py-1.5 text-sm transition-[color,background-color,transform] duration-fast active:scale-95 disabled:opacity-40 ${
                  on ? "bg-accent text-white" : "bg-tint text-accent"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* المنطقة ← المدينة. An ad stores a city and no حي. */}
        <div className="mt-6">
          <span className="mb-1.5 block font-medium">{AD_FIELD.city.label}</span>
          <PlaceCascade
            mode="form"
            districts={false}
            value={{ city: location, district: "" }}
            onChange={(next) => setLocation(next.city)}
          />
        </div>

        <div className="mt-5">
          <label htmlFor="ad-price" className="block font-medium">{AD_FIELD.price.label}</label>
          <span id="ad-price-hint" className="mt-0.5 block text-xs text-ink-faint">{AD_FIELD.price.hint}</span>
          <div className="relative mt-2">
            <input
              id="ad-price"
              aria-describedby="ad-price-hint ad-price-unit"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              maxLength={AD_LIMITS.price}
              placeholder={AD_PLACEHOLDER.price}
              disabled={busy}
              className={`pe-14 ${FIELD}`}
            />
            <span id="ad-price-unit" className="pointer-events-none absolute inset-y-0 end-3.5 grid place-items-center text-sm text-ink-faint">
              {AD_PLACEHOLDER.priceUnit}
            </span>
          </div>
        </div>

        <label className="mt-5 block">
          <span className="mb-1.5 block font-medium">
            رقم التواصل
            {builtSignIn === "api" && (
              <span className="text-sm font-normal text-ink-faint"> ({CONTACT_HINT_NEW_BACKEND})</span>
            )}
          </span>
          <input
            value={contactPhone}
            // The app's `[0-9+]` formatter, Arabic-Indic digits folded first.
            onChange={(e) => setContactPhone(toLatinDigits(e.target.value).replace(/[^0-9+]/g, ""))}
            inputMode="tel"
            maxLength={AD_LIMITS.contactPhone}
            dir="ltr"
            className={`${FIELD} tabular-nums`}
          />
        </label>
      </section>

      <section className="card p-6">
        <h2 className="text-h3 font-bold">{AD_FIELD.photos.label}</h2>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-faint">{AD_FIELD.photos.hint}</p>

        {photos.length > 0 && (
          <MotionConfig reducedMotion="user">
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {photos.map(({ url: src }, i) => (
                <motion.li key={src} layout transition={SPRING.snappy} className="relative">
                  <Image
                    src={src}
                    alt=""
                    width={160}
                    height={160}
                    className="aspect-square w-full rounded-lg bg-tint object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))}
                    aria-label="حذف الصورة"
                    className="absolute end-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-xs text-white"
                  >
                    ×
                  </button>
                </motion.li>
              ))}
            </ul>
          </MotionConfig>
        )}

        {photos.length < AD_LIMITS.images && (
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
        {/* A photo's own refusal stays beside the photos, where it was picked. */}
        {photoError && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {photoError}
          </p>
        )}
      </section>

      <section className="card p-6">
        <h2 className="flex items-center gap-2 text-h3 font-bold">
          {AD_FIELD.preview.label}
          {/* Live: the card under it is drawn from the form as it is typed. */}
          <span aria-hidden="true" className="relative inline-flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-accent" />
          </span>
        </h2>
        <p className="mt-0.5 text-xs text-ink-faint">{AD_FIELD.preview.hint}</p>
        <div className="mt-4">
          <AdPreview card={card} />
        </div>
        {coverPickerShown(photos) && (
          <CoverPicker photos={photos} disabled={busy} onPromote={(i) => setPhotos((p) => promoteCover(p, i))} />
        )}
      </section>

      {/* Never held for a photo on its way: the press is what says to wait. */}
      <SendButton
        phase={sendPhase({ sent, busy, uploading: wait.uploading > 0 })}
        label={existing ? "إعادة الإرسال للمراجعة" : "إرسال للمراجعة"}
        busyLabel="جارٍ الإرسال…"
        doneLabel={SENT_FACE.sent}
      />
      <UploadWaitLine said={wait.said} taps={wait.taps}>{UPLOAD_WAIT.advert}</UploadWaitLine>
      {/* Under the send, small, faint and centred, as the app's form ends (sponsored_ad_form_page.dart). */}
      <p className="-mt-2 text-center text-xs leading-relaxed text-ink-faint">{SEND_TERMS.advert}</p>
    </form>
  );
}
