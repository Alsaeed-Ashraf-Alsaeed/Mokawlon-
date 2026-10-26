// منصة مقاولون — what the publisher's controls under one of their sponsored ads ask of the sign-in the build runs
// (W-5a): to pause or resume it, and to delete it. Firebase's engine writes the ad's document; the new backend's asks
// the API. Chosen by myAdChoice.ts.

/** What the controls read of an ad, and nothing else: they are a client component, whose props the page carries. */
export interface MyAdRow {
  id: string;
  isActive: boolean;
}

export type MyAdResult = { ok: true } | { ok: false; message: string };

export interface MyAdEngine {
  setActive(id: string, isActive: boolean): Promise<MyAdResult>;
  remove(id: string): Promise<MyAdResult>;
}

/** The controls' lines for a failure their engine does not name: the ones they always drew. */
export const UPDATE_FAILED = "تعذر تحديث الإعلان";
export const DELETE_FAILED = "تعذر حذف الإعلان";
