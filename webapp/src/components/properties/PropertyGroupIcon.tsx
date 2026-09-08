// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * One glyph per property group, so the "browse by type" grid is scannable
 * before a word of it is read.
 *
 * Drawn inline rather than pulled from an icon package: seven paths weigh less
 * than any dependency that could supply them, and `currentColor` means each one
 * inherits the tile it sits in without a second set of colour rules.
 */
export function PropertyGroupIcon({ group, size = 22 }: { group: string; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (group) {
    case "residential":
      return (
        <svg {...common}>
          <path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
          <path d="M9.5 21v-6h5v6" />
        </svg>
      );
    case "leisure":
      return (
        <svg {...common}>
          <path d="M12 3v18" />
          <path d="M4 12a8 8 0 0 1 16 0z" />
          <path d="M7 21h10" />
        </svg>
      );
    case "commercial":
      return (
        <svg {...common}>
          <path d="M4 8h16l-1 3a3 3 0 0 1-6 0 3 3 0 0 1-6 0z" />
          <path d="M5 5h14" />
          <path d="M5.5 12.8V20h13v-7.2" />
          <path d="M10 20v-4.5h4V20" />
        </svg>
      );
    case "industrial":
      return (
        <svg {...common}>
          <path d="M3 21V11l5 3V11l5 3V8l8 5v8z" />
          <path d="M6.5 4h3l.5 5h-4z" />
        </svg>
      );
    case "land":
      return (
        <svg {...common}>
          <path d="M3 17.5 12 21l9-3.5" />
          <path d="M3 12.5 12 16l9-3.5" />
          <path d="m3 7.5 9-3.5 9 3.5-9 3.5z" />
        </svg>
      );
    case "space":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M9.5 17V7.5h3.2a2.9 2.9 0 0 1 0 5.8H9.5" />
        </svg>
      );
    case "underConstruction":
      return (
        <svg {...common}>
          <path d="M3 21h18" />
          <path d="M6 21V7l6-3 6 3v14" />
          <path d="M9 11h6M9 15h6" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M3 21h18" />
          <path d="M5 21V7l7-4 7 4v14" />
        </svg>
      );
  }
}
