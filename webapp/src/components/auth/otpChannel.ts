// منصة مقاولون — how a code reaches the person, on every form of this site that sends one (FIREBASE-SMS, owner, 7 Nov,
// first-hand: "app sender for the whatsapp and firebase for sms"): /login, /join and /request-quote, as the app offers
// the choice on each of its own (OtpChannelPicker on its welcome and two login screens). The words are the app's, by
// the channel the code went by. Nothing here loads Firebase: the SMS half is fetched only when it is used
// (apiEngine's loadSmsSignIn).
import type { Channel } from "./signInEngine";

/** The element Firebase's invisible reCAPTCHA renders into (smsEngine), drawn by a form whose engine can text. */
export const RECAPTCHA_ELEMENT = "sms-recaptcha";

/** The app's toast once a code is asked for (auth_cubit.dart's sendingToast), word for word. */
export const sendingNotice = (channel: Channel) =>
  channel === "sms"
    ? "جاري إرسال كود التحقق برسالة نصية، برجاء إدخاله في الأسفل فور وصوله"
    : "جاري إرسال كود التحقق عبر واتساب، برجاء إدخاله في الأسفل فور وصوله";

/** The app's line above the number on its code screen (otp_page.dart), word for word. */
export const sentToLine = (channel: Channel) =>
  channel === "sms" ? "أرسلنا رمزاً برسالة نصية إلى" : "أرسلنا رمزاً عبر واتساب إلى";
