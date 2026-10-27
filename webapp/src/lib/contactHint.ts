// منصة مقاولون — what the advert forms say of an empty contact number (W-5d).
//
// On the new backend an empty number is stored as none, and an advert with none shows no contact buttons: the property
// page's «واتساب المعلن» and «اتصال», and the ad page's the same (0080, 0090, 0100; the owner's answer BC: only the number
// typed). The app's property and ad forms say these words on its API build (the phone lane's follow-up to P-23, agreed
// with it). A Firebase build keeps its own words: the app's Firebase pages dial the account's number for an advert with
// none (Property.callablePhone, SponsoredAd.callablePhone).
//
// Imports nothing: both forms are client components.

/** The contact field's hint on a build for the new backend, in both forms. */
export const CONTACT_HINT_NEW_BACKEND = "اختياري — بدونه لا تظهر أزرار التواصل في الإعلان";
