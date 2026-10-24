// منصة مقاولون — what a page's view counter asks of the sign-in the build runs (W-2x): count this open of a property's
// page or a project's, for the signed-in visitor. Firebase's engine makes the counters' own writes; the new backend's
// asks the API. Chosen by viewChoice.ts.
export interface ViewEngine {
  /** Counts an open of the property keyed by `id`: Firestore's document id in a Firebase build, the API's listing id
   *  in a build for the new backend. Never throws and answers nothing: a lost view is not worth an error surface. */
  property(id: string): Promise<void>;
  /** The same for a project: Firebase's `customerPhone|date`, or the API's project id. */
  request(id: string): Promise<void>;
}
