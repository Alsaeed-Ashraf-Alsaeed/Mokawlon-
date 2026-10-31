// منصة مقاولون — what the advert forms say of an empty contact number (W-5d).
//
// On the new backend an empty number is stored as none, and an advert with none shows no call and no WhatsApp: the
// property page's «واتساب المعلن» and «اتصال», and the ad page's the same (0080, 0090, 0100; the owner's answer BC: only
// the number typed). The ad page has nothing else, and the app's ad form says so on its API build (the phone lane's
// follow-up to P-23, agreed with it). The property page has «مراسلة» by the advert (W-14c, as the app's since J-2a), its
// one door with no number, and both property forms say that, in the app's words. A Firebase build keeps its own
// words: the app's Firebase pages dial the account's number for an advert with none (Property.callablePhone,
// SponsoredAd.callablePhone).
//
// Imports nothing: both forms are client components.

/** The ad form's contact hint on a build for the new backend: an ad page has no other door. */
export const CONTACT_HINT_NEW_BACKEND = "اختياري — بدونه لا تظهر أزرار التواصل في الإعلان";

/** The property form's, there: with no number the page offers «مراسلة» by the advert alone (property_form_page.dart). */
export const CONTACT_HINT_PROPERTY_NEW_BACKEND = "اختياري — بدونه لا يظهر في الإعلان إلا زر المراسلة";
