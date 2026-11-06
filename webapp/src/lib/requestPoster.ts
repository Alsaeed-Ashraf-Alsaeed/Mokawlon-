// منصة مقاولون — who may post a project request (NOT-A-CUSTOMER, owner 6 Nov, first-hand): an account of «صاحب مشروع أو
// عقار», never a contractor's. The API refuses a contractor's D3 by name (409 conflict `not_a_customer`, 0369); the site
// does not offer the form to one, as the app offers «اطلب خدمة» to a non-contractor only (SIGNUP-ROLES' comparison).

/** The sentence the API's refusal is worded by on both clients (the app's lane holds it word for word). */
export const NOT_A_CUSTOMER = "طلب المشاريع متاح لحساب صاحب المشروع فقط";

/** Where a contractor goes instead: the board of requested projects, to quote on them. */
export const CONTRACTOR_INSTEAD = { href: "/requests", label: "تصفّح المشاريع المطلوبة" } as const;
