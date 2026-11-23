// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The colours of a path step (the app's step colours), in a module of their own: the path's two drawers — «مسار عرضك» (the server
 * component QuoteJourney) and the customer's card (PathStep, in OffersList's client graph) — share them, and a client card must not
 * pull the server module and what it imports (CountUp, JourneyRail, the standing) to read four class names per tone.
 */
import type { StepTone } from "@/lib/models/quoteJourney";

/** The app's colours for a step: the brand, the customer's amber, an agreement's green, a visit's blue, a refusal. */
export const TONE: Record<StepTone, { ink: string; dot: string; soft: string; ring: string }> = {
  accent: { ink: "text-accent", dot: "bg-accent", soft: "bg-accent-soft text-accent", ring: "bg-accent/35" },
  amber: { ink: "text-[#B26A00]", dot: "bg-[#B26A00]", soft: "bg-[#FBF0E0] text-[#B26A00]", ring: "bg-[#B26A00]/35" },
  green: { ink: "text-[#2E7D32]", dot: "bg-[#2E7D32]", soft: "bg-[#E6F2E7] text-[#2E7D32]", ring: "bg-[#2E7D32]/35" },
  blue: { ink: "text-[#1565C0]", dot: "bg-[#1565C0]", soft: "bg-[#E3EDF9] text-[#1565C0]", ring: "bg-[#1565C0]/35" },
  blueGrey: { ink: "text-[#546E7A]", dot: "bg-[#546E7A]", soft: "bg-[#EBEFF1] text-[#546E7A]", ring: "bg-[#546E7A]/30" },
  grey: { ink: "text-[#757575]", dot: "bg-[#757575]", soft: "bg-[#EFEFEF] text-[#757575]", ring: "bg-[#757575]/30" },
  greyDark: { ink: "text-[#616161]", dot: "bg-[#616161]", soft: "bg-[#ECECEC] text-[#616161]", ring: "bg-[#616161]/30" },
  red: { ink: "text-[#C62828]", dot: "bg-[#C62828]", soft: "bg-[#FBE9E9] text-[#C62828]", ring: "bg-[#C62828]/30" },
};
