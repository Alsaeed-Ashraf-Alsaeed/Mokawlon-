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
  /** Firebase's count; null in a build for the new backend, whose owner's list does not carry one. */
  views: number | null;
  /**
   * Approved, and its licence has lapsed or its run is over, closed or not: switching it back on cures neither (the API
   * refuses it, `licence_expired` or `run_ended`), and on the new backend the worker's sweep switches a lapsed ad off
   * again. The label's «منتهي الصلاحية» keeps the deal's exclusion (`ownerStatusOf`); the switch does not (rev22's F1 on
   * PILL-SIBLINGS: a closed ad past its run or its licence kept a switch that did nothing).
   */
  runOver: boolean;
}

export type MyPropertyResult = { ok: true } | { ok: false; message: string };

export interface MyPropertyEngine {
  setFlags(id: string, flags: PropertyFlags): Promise<MyPropertyResult>;
  remove(id: string): Promise<MyPropertyResult>;
}

/** The controls' lines for a failure their engine does not name. */
export const UPDATE_FAILED = "تعذر تحديث الإعلان";
export const REMOVE_FAILED = "تعذر حذف الإعلان";
