// منصة مقاولون — what the owner's controls under one of their property ads ask of the sign-in the build runs (W-2f):
// to set its flags (pause or resume it, mark its deal) and to delete it. Firebase's engine writes the ad's document;
// the new backend's asks the API. Chosen by myPropertyChoice.ts.
import type { PropertyDealStatus, PropertyStatus } from "@/lib/models/property";
import type { PropertyFlags } from "@/lib/api/properties";

/** What the controls read of an ad, and nothing else: they are a client component, whose props the page carries. */
export interface MyPropertyRow {
  id: string;
  status: PropertyStatus;
  isActive: boolean;
  dealStatus: PropertyDealStatus;
  /** The ad's view count, which the card draws; null where none was read. */
  views: number | null;
  /**
   * Approved, and its licence has lapsed or its run is over, closed or not: switching it back on cures neither (the API
   * refuses it, `licence_expired` or `run_ended`), and on the new backend the worker's sweep switches a lapsed ad off
   * again. The label's «منتهي الصلاحية» keeps the deal's exclusion (`ownerStatusOf`); the switch does not (rev22's F1 on
   * PILL-SIBLINGS: a closed ad past its run or its licence kept a switch that did nothing).
   */
  runOver: boolean;
  /** 0484: hidden by its broker's FAL ending — no switch (the server refuses it, `fal_hidden`) until the renewal. */
  falHidden: boolean;
  /** «تعديل», or «تعديل وإعادة الإرسال» over a refusal or a lapsed licence (`editLabelOf`). */
  editLabel: string;
}

/** `reload`: the ad's run ended or its licence lapsed under the page (`run_ended`, `licence_expired`), so the list is
 *  read again and the card redrawn without its switch, with the line kept (rev11's S-b on SWITCH-RUN). */
export type MyPropertyResult = { ok: true } | { ok: false; message: string; reload?: boolean };

export interface MyPropertyEngine {
  setFlags(id: string, flags: PropertyFlags): Promise<MyPropertyResult>;
  remove(id: string): Promise<MyPropertyResult>;
}

/** The controls' lines for a failure their engine does not name. */
export const UPDATE_FAILED = "تعذر تحديث الإعلان";
export const REMOVE_FAILED = "تعذر حذف الإعلان";
