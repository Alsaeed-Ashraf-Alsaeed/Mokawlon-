// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The icons «عرضي على هذا المشروع» draws, by the app's meaning (Material's send, forum, handshake, event, flag,
// check_circle, cancel, do_not_disturb_on, undo, route, description, view_timeline, chat, location_on, map, lock,
// receipt): one stroke set, inheriting the colour, mirrored where a direction is read (RTL). Pure markup: no client code.
import type { StepIcon } from "@/lib/models/quoteJourney";

const base = "shrink-0 fill-none stroke-current stroke-2";
const round = { strokeLinecap: "round", strokeLinejoin: "round" } as const;

function Svg({ className = "size-4", children }: { className?: string; children: React.ReactNode }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`${base} ${className}`}>
      {children}
    </svg>
  );
}

const PATHS: Record<StepIcon, React.ReactNode> = {
  send: <path {...round} d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3Z" />,
  forum: (
    <>
      <path {...round} d="M4 5h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H8l-4 3V6a1 1 0 0 1 1-1Z" />
      <path {...round} d="M19 9h1a1 1 0 0 1 1 1v10l-3-2.5h-6a1 1 0 0 1-1-1V17" />
    </>
  ),
  handshake: (
    <>
      <path {...round} d="m11 17 2 2a1.4 1.4 0 0 0 2-2" />
      <path {...round} d="m14 14 2.5 2.5a1.4 1.4 0 0 0 2-2l-3.9-3.9a2 2 0 0 0-2.8 0l-.9.9a1.4 1.4 0 0 1-2-2l2.8-2.8a4 4 0 0 1 4.5-.8l.4.2a3 3 0 0 0 2.1.2L21 5" />
      <path {...round} d="m21 3 1 9h-2M3 3 2 12l6.5 6.5a1.4 1.4 0 0 0 2-2M3 4h8" />
    </>
  ),
  declined: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path {...round} d="M7.5 12h9" />
    </>
  ),
  event: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path {...round} d="M8 3v4M16 3v4M3.5 10h17M8 14h3" />
    </>
  ),
  flag: <path {...round} d="M5 21V4m0 0h11l-1.8 4L16 12H5" />,
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path {...round} d="m8 12.5 2.8 2.8L16.5 9.5" />
    </>
  ),
  cancel: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path {...round} d="m9 9 6 6m0-6-6 6" />
    </>
  ),
  notPicked: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path {...round} d="M7.5 12h9" />
    </>
  ),
  undo: (
    <g className="rtl:-scale-x-100" style={{ transformOrigin: "center" }}>
      <path {...round} d="M9 14 4 9l5-5" />
      <path {...round} d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </g>
  ),
};

export function StepGlyph({ icon, className }: { icon: StepIcon; className?: string }) {
  return <Svg className={className}>{PATHS[icon]}</Svg>;
}

export type SectionIcon = "route" | "description" | "timeline" | "chat" | "location" | "lock" | "receipt" | "map";

const SECTION: Record<SectionIcon, React.ReactNode> = {
  route: (
    <>
      <circle cx="6" cy="19" r="2.2" />
      <circle cx="18" cy="5" r="2.2" />
      <path {...round} d="M8.2 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.8" />
    </>
  ),
  description: (
    <>
      <path {...round} d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
      <path {...round} d="M14 3v5h5M9 13h6M9 17h6" />
    </>
  ),
  timeline: (
    <>
      <path {...round} d="M4 6h16M4 12h16M4 18h16" />
      <circle cx="8" cy="6" r="1.6" className="fill-current" />
      <circle cx="14" cy="12" r="1.6" className="fill-current" />
      <circle cx="10" cy="18" r="1.6" className="fill-current" />
    </>
  ),
  chat: <path {...round} d="M4 5h16v11H9l-5 4V5Z" />,
  location: (
    <>
      <path {...round} d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path {...round} d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  receipt: (
    <>
      <path {...round} d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21V3Z" />
      <path {...round} d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
  map: (
    <>
      <path {...round} d="m9 4-5 2v14l5-2 6 2 5-2V4l-5 2-6-2Z" />
      <path {...round} d="M9 4v14M15 6v14" />
    </>
  ),
};

export function SectionGlyph({ icon, className }: { icon: SectionIcon; className?: string }) {
  return <Svg className={className}>{SECTION[icon]}</Svg>;
}

/** The chevron that says «go there», pointing the way a right-to-left page reads. */
export function Onward({ className = "size-5" }: { className?: string }) {
  return (
    <Svg className={`${className} rtl:-scale-x-100`}>
      <path {...round} d="m9 6 6 6-6 6" />
    </Svg>
  );
}
