// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { PLACES } from "@/lib/cities";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { TRADES } from "@/lib/generated/services";
import { validateCity, validateName } from "@/lib/phone";
import { toLatinDigits } from "@/lib/digits";
import {
  ABOUT_ME_MAX,
  PROFILE_NAME_MAX,
  PROFILE_RULE_COPY,
  PROFILE_TRADES_MAX,
  profileRuleError,
  rateTyped,
} from "@/lib/models/profileRules";
import { completenessOf } from "@/lib/models/completeness";
import { RENAME_UNVERIFIES, userFromJson, type UserModel } from "@/lib/models/user";
import { Reveal } from "@/components/motion/Reveal";
import { BusyLabel } from "@/components/Busy";
import { ACCEPTED } from "@/lib/imageAccept";
import { loadProfileEngine } from "./profileChoice";
import { photoAfterSave } from "./profileEngine";
import type { PhotoChange } from "./profileEngine";
import { personPhoto } from "@/lib/personPicture";
import { MORPH_HOLD } from "@/components/ui/MorphButton";
import { formUnsaved, ProfileSaveBar, savedShown, saveLifted, type SavedFields } from "./ProfileSaveBar";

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
export function ProfileEditor({
  initial,
  renameUnverifies = false,
}: {
  initial: Record<string, unknown>;
  /** The build's backend takes the badge away on a rename (the new backend's 0110); Firebase's build does not say so. */
  renameUnverifies?: boolean;
}) {
  const user: UserModel = userFromJson(initial, initial.phone as string);
  const router = useRouter();
  // Said before the save, not discovered after it (the app's rename sheet, rev22's API-ONLY W-2).
  const warnRename = renameUnverifies && user.verificationStatus === "verified";
  // The warning is the name field's DESCRIPTION, not part of its name: outside the <label>, which names the field by
  // all of its text, and pointed at by aria-describedby, so a screen reader says «الاسم» and then the sentence (rev11's
  // FR18 note 4a: inside the label the whole sentence was the field's name, on every focus).
  const renameNoteId = useId();

  const [name, setName] = useState(user.name);
  const [location, setLocation] = useState(user.location);
  const [aboutMe, setAboutMe] = useState(user.aboutMe);
  const [hourlyRate, setHourlyRate] = useState(user.hourlyRate);
  const [isAvailable, setIsAvailable] = useState(user.isAvailable);
  const [services, setServices] = useState<string[]>(user.services);
  const [imageUrl, setImageUrl] = useState(user.imageUrl);
  const [photo, setPhoto] = useState<PhotoChange>({ kind: "kept" });
  const [photoBusy, setPhotoBusy] = useState(false);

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
    // So the bar moves the moment a photo is chosen, like every other field
    // here. `completenessOf` scores `imageUrl`, and leaving it out of the
    // override meant the one gap the card kept naming never closed on screen.
    imageUrl,
  });

  // What was last saved, or read: while the form differs from it, or holds a photo picked or removed and not yet sent, a
  // change is unsaved, and on a phone the save stays at the foot of the screen (ProfileSaveBar; A-NEXT 27).
  const draft: SavedFields = { name, location, aboutMe, hourlyRate, isAvailable, services, imageUrl };
  const [savedDraft, setSavedDraft] = useState<SavedFields>(() => ({
    name: user.name,
    location: user.location,
    aboutMe: user.aboutMe,
    hourlyRate: user.hourlyRate,
    isAvailable: user.isAvailable,
    services: user.services,
    imageUrl: user.imageUrl,
  }));
  const unsaved = formUnsaved(draft, savedDraft, photo.kind);
  // The moment after a save lands (MorphButton's hold for its ✓), so its «تم الحفظ» is read where the save was pressed.
  const [holding, setHolding] = useState(false);
  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setHolding(false), MORPH_HOLD);
    return () => clearTimeout(timer);
  }, [holding]);

  // The app's services page refuses an eleventh trade (profile_sub_pages.dart): said here when it is picked, so the
  // save is never the first to hear of it. A profile already past the cap (one loaded before it) can still drop some.
  function toggleService(label: string) {
    if (!services.includes(label) && services.length >= PROFILE_TRADES_MAX) {
      setError(PROFILE_RULE_COPY.tooManyTrades);
      return;
    }
    setError(null);
    setServices((s) =>
      s.includes(label) ? s.filter((x) => x !== label) : [...s, label],
    );
  }

  /** Uploaded on pick, saved with the rest — so a chosen photo that is never
   *  saved leaves an orphan object rather than a half-written profile. */
  async function pickPhoto(file: File | null) {
    if (!file) return;
    setPhotoBusy(true);
    setError(null);
    try {
      // Where the build's photos go, by its engine (`./profileChoice`): Firebase's storage, or the new backend's
      // store at the app's three sizes; either is loaded when a photo is picked.
      const engine = await loadProfileEngine();
      const picked = await engine.upload(file);
      if (picked.ok) {
        setImageUrl(picked.url);
        setPhoto(picked.upload ? { kind: "uploaded", upload: picked.upload } : { kind: "kept" });
        // The form has changed since any «تم الحفظ»: the photo is not saved until the next save sends it.
        setSaved(false);
      } else {
        setError(picked.message);
      }
    } catch {
      setError("تعذر رفع الصورة، برجاء المحاولة مرة أخرى");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function save() {
    const nameError = validateName(name, isCompany);
    // The app's sheets' rules (`profileRules`): the name and the about through the content filter, the about's
    // words, the rate a number above zero — each asked of a field this save changes.
    const ruleError = profileRuleError(
      { name, aboutMe, hourlyRate },
      { name: user.name, aboutMe: user.aboutMe, hourlyRate: user.hourlyRate },
      !user.wasCustomer,
    );
    const cityError = validateCity(location, PLACES);
    if (nameError || ruleError || cityError) {
      setError(nameError ?? ruleError ?? cityError);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    // What this save sends of the photo: a pick or «إزالة» that lands while it is in flight is the next save's.
    const sent = photo;
    try {
      // What a save sends, and what a refusal says, is the build's engine's (`./profileChoice`): Firebase's
      // `users` document, or the new backend's PATCH /me and PUT /me/services.
      const engine = await loadProfileEngine();
      const result = await engine.save({
        phone: user.phone,
        name,
        location,
        aboutMe,
        hourlyRate,
        isAvailable,
        services,
        imageUrl,
        photo: sent,
        contractor: !user.wasCustomer,
      });
      if (result.ok) {
        setSaved(true);
        setPhoto((cur) => photoAfterSave(sent, cur));
        // A verified account renamed is verified no more: the page reads the account again (one read, currentMe), so it
        // draws the standing the server now holds — and no longer warns of a badge already gone. Any other save leaves
        // the standing as it was, and reads nothing.
        if (warnRename && name.trim() !== user.name.trim()) router.refresh();
        // What this save sent is what the form is compared with from now on; the bar holds a moment before it goes.
        setSavedDraft(draft);
        setHolding(true);
      } else {
        setError(result.message);
      }
    } catch {
      setError("تعذر الحفظ، برجاء المحاولة مرة أخرى");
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
        // Not while a photo uploads: a save then would say «تم الحفظ» without it (the W-2d review's F1).
        if (busy || photoBusy) return;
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
        {/* The photo this page's own lede promises — «الاسم، الصورة، المدينة
            والتخصصات» — and which it did not offer. The completeness card
            beside it scores `imageUrl`, so a contractor editing from the
            browser was told their profile was incomplete and shown no control
            that could complete it. `isString('imageUrl', 800)` has always let
            the owner author it; only the site was missing. */}
        <Field label="الصورة">
          <div className="flex items-center gap-3">
            {/* The account's own picture, or its role's where it has none, as «حسابي» draws it in the app (242a6c549). */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={personPhoto(imageUrl, user.wasCustomer ? "customer" : "contractor")}
              alt=""
              className="h-16 w-16 rounded-full bg-tint object-cover"
            />
            <div className="flex flex-wrap items-center gap-2">
              <label className={`${PHOTO_BUTTON} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>
                {photoBusy ? "جارٍ الرفع…" : "اختر صورة"}
                <input
                  type="file"
                  accept={ACCEPTED}
                  className="sr-only"
                  // Not while a save is in flight either: its «تم الحفظ» would show over a photo it did not send
                  // (the W-2d review's second Low), as the save waits for an upload.
                  disabled={photoBusy || busy}
                  onChange={(e) => {
                    pickPhoto(e.target.files?.[0] ?? null);
                    // Cleared so re-picking the same file fires `change` again (rev11's FEATURE REVIEW 22, F-2).
                    e.target.value = "";
                  }}
                />
              </label>
              {imageUrl && (
                <button
                  type="button"
                  disabled={photoBusy || busy}
                  onClick={() => {
                    setImageUrl("");
                    setPhoto({ kind: "removed" });
                    setSaved(false);
                  }}
                  className={PHOTO_BUTTON}
                >
                  إزالة
                </button>
              )}
            </div>
          </div>
        </Field>

        <Field label={isCompany ? "اسم المنشأة" : "الاسم"}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={PROFILE_NAME_MAX}
            aria-describedby={warnRename ? renameNoteId : undefined}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
          />
        </Field>
        {warnRename && <p id={renameNoteId} className="mt-2 text-sm text-ink-faint">{RENAME_UNVERIFIES}</p>}

        {/* المنطقة ← المدينة. No حي rung: an account stores a city. On a phone each select has a 44px floor (A16 measured
            them 41px at 390), given from here so the cascade's own look stays the one it draws everywhere. */}
        <Field label="المدينة">
          <PlaceCascade
            className={PLACE_FLOOR}
            mode="form"
            districts={false}
            value={{ city: location, district: "" }}
            onChange={(next) => setLocation(next.city)}
          />
        </Field>

        {!user.wasCustomer && (
          <Field label="سعر ساعة العمل">
            <input
              value={hourlyRate}
              // `_priceFormatters`: digits and the point, at most `_Limits.price` of them; Arabic-Indic digits folded.
              onChange={(e) => setHourlyRate(rateTyped(toLatinDigits(e.target.value)))}
              maxLength={9}
              inputMode="decimal"
              dir="ltr"
              placeholder="بالريال السعودي"
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
          </Field>
        )}

        {/* A contractor's, as the app's «نبذة عني» row is (profile_page.dart, `_isContractor`). */}
        {!user.wasCustomer && (
          <Field label="نبذة عني">
            <textarea
              value={aboutMe}
              onChange={(e) => setAboutMe(e.target.value)}
              maxLength={ABOUT_ME_MAX}
              rows={5}
              placeholder="حتى 40 كلمة..."
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent leading-relaxed"
            />
            <span className="mt-1 block text-xs text-ink-faint tabular-nums">
              {aboutMe.length} / {ABOUT_ME_MAX}
            </span>
          </Field>
        )}

        {!user.wasCustomer && (
          <label className={`group mt-4 inline-flex cursor-pointer items-center gap-2.5 ${SWITCH_HIT}`}>
            <input
              type="checkbox"
              checked={isAvailable}
              onChange={(e) => setIsAvailable(e.target.checked)}
              className="peer sr-only"
            />
            {/* The box drawn as the directory's «الحسابات الموثّقة فقط» is (ContractorFilters): a ✓ on the brand green. */}
            <span
              aria-hidden="true"
              className="grid size-5 place-items-center rounded-md border border-line bg-surface text-white transition-[background-color,border-color,transform,scale] duration-fast group-hover:border-accent/50 group-active:scale-90 peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 12.5 4.5 4.5L19 7" />
              </svg>
            </span>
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
          {/* As V's Chip looks: the trades not picked lie quiet, a picked one fills with the brand green, each answers a
              press. Not the Chip itself: its ✓ slot widens each of the hundred, and at 390 the list ran 1,228px longer. The
              outline is a ring, which takes no room, so the list wraps as it did. Below sm each answers a 44px finger both
              ways: a 44px floor, and a 44px least width for the short trades («بناء» stood 42px wide). */}
          <div className="mt-3 flex flex-wrap gap-2">
            {TRADES.map((t) => {
              const on = services.includes(t.label);
              return (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => toggleService(t.label)}
                  aria-pressed={on}
                  className={`rounded-pill px-3 py-1.5 text-sm transition-[background-color,color,box-shadow,transform,scale] duration-fast active:scale-[0.97] max-sm:min-h-11 max-sm:min-w-11 ${
                    on
                      ? "bg-accent text-white shadow-glow"
                      : "bg-surface text-ink-muted ring-1 ring-inset ring-line hover:text-accent hover:ring-accent/45"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* The refusal's line, «تم الحفظ» and the save, each as it was: on a phone they stick to the foot of the screen while a
          change is unsaved, and for the moment after a save lands (ProfileSaveBar). */}
      <ProfileSaveBar lifted={saveLifted({ unsaved, busy, holding })}>
        {error && (
          <p role="alert" className="rise-in text-sm text-red-600">
            {error}
          </p>
        )}
        {savedShown({ saved, unsaved }) && <p className="rise-in text-sm text-accent">تم الحفظ</p>}

        <button
          type="submit"
          disabled={busy || photoBusy}
          className="btn btn-primary disabled:opacity-60"
        >
          <BusyLabel busy={busy} busyText="جارٍ الحفظ…">حفظ التغييرات</BusyLabel>
        </button>
      </ProfileSaveBar>
    </form>
  );
}

/** «اختر صورة» and «إزالة»: a hover to the brand green and a press; on a phone a 44px floor, the words centred (A17, 20 Nov 2026:
 *  A16 measured both 38px tall at 390). */
const PHOTO_BUTTON =
  "inline-flex items-center rounded-xl border border-line px-3.5 py-2 text-sm transition-[border-color,color,transform,scale] duration-fast hover:border-accent/50 hover:text-accent active:scale-[0.97] disabled:opacity-60 max-sm:min-h-11";

/** The place selects' floor on a phone, set on the cascade's wrapper so it reaches each select and leaves its look alone. */
const PLACE_FLOOR = "max-sm:[&_select]:min-h-11";

/** «متاح لاستقبال أعمال جديدة» stood 24px tall at 390 (A16): the row keeps its look, and its hit area is a 44px band centred on
 *  it, as SeeAll's links have (SEE_ALL_HIT). Positioned, the label also holds its sr-only checkbox. */
const SWITCH_HIT = "relative before:absolute before:inset-x-0 before:inset-y-[calc(50%-1.375rem)] before:content-['']";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mt-4 block first:mt-0">
      <span className="mb-1.5 block font-medium">{label}</span>
      {children}
    </label>
  );
}
