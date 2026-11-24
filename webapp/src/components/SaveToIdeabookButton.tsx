// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The closed «احفظ في دفتر أفكار» button, without the sheet behind it: what `SaveToIdeabookLive` draws for a signed-in visitor, and what
 * `SaveToIdeabook` draws for a guest, who saves nothing (the owner, 24 Nov 2026: «the user can't save anything unless they are signed
 * in»). The app's `showSaveToIdeabookSheet` is the one door into a book: a guest is not shown the sheet, and the tap says «سجل الدخول لاستخدام
 * حسابك» (`saySignInToUse`) and saves nothing. It lives on its own so the gate in front of the lazy half can draw it without fetching the half.
 */
export const SAVE_TO_IDEABOOK = "احفظ في دفتر أفكار";

export function SaveToIdeabookButton({ label = SAVE_TO_IDEABOOK, onPress }: { label?: string; onPress: () => void }) {
  return (
    <button type="button" onClick={onPress} className="btn btn-outline w-full">
      {label}
    </button>
  );
}
