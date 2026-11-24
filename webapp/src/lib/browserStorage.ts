// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Two helpers the site's code shares and that belonged to a guest's saved list until the owner's rule of 24 Nov 2026 («the user
 * can't save anything unless they are signed in»): the browser's storage, and the API's own id. The guest's list is gone (the app's
 * saved stores hold nothing, load nothing and write nothing for a guest: saved_contractors.dart), so these live here, on their own.
 */

/** One of the API's own ids — a uuid, the only shape L2 takes (saved_remote.dart's `isApiId`). */
export function isApiId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

/** The browser's storage, or none (no window, or a browser that refuses it). */
export function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
