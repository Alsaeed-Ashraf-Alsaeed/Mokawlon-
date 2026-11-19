// منصة مقاولون — what the publisher's controls under one of their sponsored ads ask of the sign-in the build runs
// (W-5a): to pause or resume it, to delete it, and on the new backend to renew it (R22-W13-2). Firebase's engine writes
// the ad's document; the new backend's asks the API. Chosen by myAdChoice.ts.

/**
 * What the controls read of an ad, and nothing else: they are a client component, whose props the page carries.
 * `ended` is the page's reading of the ad's run, and `renewable` whether this build's controls offer «إعادة النشر» for
 * it: approved, its run ended, and the new backend's (the Firebase build's renewal is left, the old build's).
 */
export interface MyAdRow {
  id: string;
  isActive: boolean;
  approved: boolean;
  ended: boolean;
  renewable: boolean;
}

/** `reload`: the ad moved under the page (renewed or withdrawn elsewhere, or its run ended while the page was open), so
 *  the list is read again with the line. */
export type MyAdResult = { ok: true } | { ok: false; message: string; reload?: boolean };

export interface MyAdEngine {
  setActive(id: string, isActive: boolean): Promise<MyAdResult>;
  remove(id: string): Promise<MyAdResult>;
  /** The new backend's alone: the Firebase build draws no «إعادة النشر». */
  renew?(id: string): Promise<MyAdResult>;
}

/** The controls' lines for a failure their engine does not name: the ones they always drew. */
export const UPDATE_FAILED = "تعذر تحديث الإعلان";
/** The switch's («إيقاف مؤقت» / «تشغيل») for a failure nothing names, in the app's toast: my_sponsored_ads_page.dart's
 *  `_togglePause`, `writeFailureText(…, otherwise: 'تعذر تنفيذ الإجراء')`. */
export const TOGGLE_FAILED = "تعذر تنفيذ الإجراء";
export const DELETE_FAILED = "تعذر حذف الإعلان";
/** The renewal's, as the app's «إعلاناتي» words them (my_sponsored_ads_page.dart's _renew, and SponsoredCubit.renew). */
export const RENEW_FAILED = "تعذر إعادة النشر، حاول مرة أخرى";
export const RENEW_GONE = "لم يعد هذا الإعلان موجودًا";
export const RENEW_SENT = "أُرسل إعلانك للمراجعة، وسيُعرض بعد اعتماده";
export const RENEW_CONFIRM = "سيُرسل إعلانك للمراجعة من جديد، وبعد اعتماده يُعرض 30 يومًا أخرى.";

/** «إعلاناتي»'s question before a deletion, and its toast once done: my_sponsored_ads_page.dart's `_delete`
 *  (showConfirmDialog, its cancelText the default «إلغاء»; showDoneToast). The ad's own page asks in its own words
 *  (adDetail's OWN_AD_DELETE, sponsored_ad_page.dart's). */
export const MY_AD_DELETE = {
  title: "حذف الإعلان",
  body: "سيتم حذف هذا الإعلان نهائيًا.",
  confirm: "حذف",
  cancel: "إلغاء",
  done: "تم حذف الإعلان",
} as const;

/** «إعلاناتي»'s question before a renewal, and its toast once sent: `_renew`, its message the app's with
 *  kSponsoredAdDurationDays (sponsored_ad_model.dart: 30). */
export const MY_AD_RENEW = {
  title: "إعادة نشر الإعلان",
  body: RENEW_CONFIRM,
  confirm: "إعادة النشر",
  cancel: "إلغاء",
  done: RENEW_SENT,
} as const;
