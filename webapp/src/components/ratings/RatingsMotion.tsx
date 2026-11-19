// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * The ratings pages' own motion, in CSS, so it runs on the first paint with no script: the stars filling in (`Stars animated`),
 * the thread's line growing down from the rater's photo, its elbow drawing into the answer, the answer arriving, the marked
 * rating's ring, and a profile's photo and chips popping in. Transform and opacity only, except the elbow's stroke (paint, no layout). The durations and curves are the site's
 * tokens (globals.css), and its reduced-motion rule collapses every one of them to nothing. React hoists the sheet once per page
 * (`href` + `precedence`), however many cards and tiles ask for it. Area styles live in the area's components (BRIEF).
 */
export const RATINGS_MOTION_CSS = `
@keyframes mk-star-window { from { transform: translateX(100%); } to { transform: none; } }
@keyframes mk-star-content { from { transform: translateX(-100%); } to { transform: none; } }
.mk-star-window { animation: mk-star-window var(--duration-deliberate) var(--ease-emphasized) both; animation-delay: 120ms; }
.mk-star-content { animation: mk-star-content var(--duration-deliberate) var(--ease-emphasized) both; animation-delay: 120ms; }
@keyframes mk-grow-down { from { transform: scaleY(0); } to { transform: none; } }
.mk-thread-line { transform-origin: top; animation: mk-grow-down var(--duration-slow) var(--ease-enter) both; animation-delay: 80ms; }
@keyframes mk-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
.mk-thread-elbow { stroke-dasharray: 1; animation: mk-draw var(--duration-medium) var(--ease-enter) both; animation-delay: 360ms; }
@keyframes mk-reply-in { from { opacity: 0; transform: translateY(-6px) scale(.98); } to { opacity: 1; transform: none; } }
.mk-reply-in { transform-origin: top; animation: mk-reply-in var(--duration-slow) var(--ease-emphasized) both; animation-delay: 420ms; }
@keyframes mk-grow-x { from { transform: scaleX(0); } to { transform: none; } }
.mk-grow-x { transform-origin: 100% 50%; animation: mk-grow-x var(--duration-deliberate) var(--ease-emphasized) both; animation-delay: 160ms; }
@keyframes mk-focus-ring { 0% { opacity: 0; transform: scale(.985); } 40% { opacity: 1; } 100% { opacity: 1; transform: none; } }
.mk-focus-ring { animation: mk-focus-ring var(--duration-deliberate) var(--ease-pop) both; }
@keyframes mk-chip-pop { 0% { opacity: 0; transform: scale(.6) translateY(6px); } 70% { opacity: 1; transform: scale(1.06); } 100% { opacity: 1; transform: none; } }
.mk-chip-pop { animation: mk-chip-pop var(--duration-slow) var(--ease-pop) both; }
@keyframes mk-avatar-in { from { opacity: 0; transform: scale(.82); } to { opacity: 1; transform: none; } }
.mk-avatar-in { animation: mk-avatar-in var(--duration-deliberate) var(--ease-emphasized) both; }
@keyframes mk-row-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.mk-row-in { animation: mk-row-in var(--duration-slow) var(--ease-enter) both; }
`;

export function RatingsMotion() {
  return (
    <style href="mk-ratings-motion" precedence="default">
      {RATINGS_MOTION_CSS}
    </style>
  );
}
