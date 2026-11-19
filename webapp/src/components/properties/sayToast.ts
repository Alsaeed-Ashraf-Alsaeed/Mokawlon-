// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * «عقاراتي»'s two toasts, through the site's one `toast()` (the root layout's <Toaster />): the app's showDoneToast for
 * a write that landed and showAlertToast for one that did not (shared.dart), each on screen for the app's four seconds.
 */
import { toast } from "@/components/ui/toastStore";

/** shared.dart's `duration: const Duration(seconds: 4)`, the same for both. */
export const APP_TOAST_MS = 4000;

/** showDoneToast: «تم التحقق من رخصة فال — عادت إعلاناتك المخفية». */
export const sayDone = (message: string): number => toast(message, { tone: "success", duration: APP_TOAST_MS });

/** showAlertToast: why a write did not land, in the app's words. */
export const sayAlert = (message: string): number => toast(message, { tone: "error", duration: APP_TOAST_MS });
