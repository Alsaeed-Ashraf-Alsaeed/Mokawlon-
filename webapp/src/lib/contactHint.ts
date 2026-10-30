// منصة مقاولون — what the advert forms say of an empty contact number (W-5d).
//
// On the new backend an empty number is stored as none, and an advert with none shows no contact buttons: the property
// page's «واتساب المعلن» and «اتصال», and the ad page's the same (0080, 0090, 0100; the owner's answer BC: only the number
// typed). The app's ad form says these words on its API build (the phone lane's follow-up to P-23, agreed with it).
// Its property form there has said, since J-2a,
// «اختياري — بدونه لا يظهر في الإعلان إلا زر المراسلة»: the app's property page
// offers «مراسلة» by the advert to an advert with no number. The site's property form takes those words with its
// advert-chat port (the site lane's, outstanding). A Firebase build keeps its own words: the app's Firebase pages dial
// the account's number for an advert with none (Property.callablePhone, SponsoredAd.callablePhone).
//
// Imports nothing: both forms are client components.

/** The contact field's hint on a build for the new backend, in both forms. */
export const CONTACT_HINT_NEW_BACKEND = "اختياري — بدونه لا تظهر أزرار التواصل في الإعلان";
