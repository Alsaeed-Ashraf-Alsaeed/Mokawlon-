// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/** The account rail's glyphs. Inline for the reason `PropertyGroupIcon` is:
 *  thirteen paths weigh less than any package that could supply them. */
export function MeNavIcon({ icon, size = 17 }: { icon: string; size?: number }) {
  const c = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (icon) {
    case "home":
      return (
        <svg {...c}>
          <path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
          <path d="M9.5 21v-6h5v6" />
        </svg>
      );
    case "box":
      return (
        <svg {...c}>
          <path d="M3 8.5 12 4l9 4.5v7L12 20l-9-4.5z" />
          <path d="M3 8.5 12 13l9-4.5M12 13v7" />
        </svg>
      );
    case "megaphone":
      return (
        <svg {...c}>
          <path d="M3 11l18-5v12L3 14v-3z" />
          <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
        </svg>
      );
    case "clipboard":
      return (
        <svg {...c}>
          <rect x="5" y="4.5" width="14" height="16" rx="2.5" />
          <path d="M9 4.5V3.6A1.6 1.6 0 0 1 10.6 2h2.8A1.6 1.6 0 0 1 15 3.6v.9" />
          <path d="M9 11h6M9 15h4" />
        </svg>
      );
    // A toolbox, the app's mark for «أطلب تنفيذ خدمة أو مشروع» (Icons.home_repair_service).
    case "tool":
      return (
        <svg {...c}>
          <rect x="3" y="8" width="18" height="12" rx="2" />
          <path d="M9 8V5.8A1.8 1.8 0 0 1 10.8 4h2.4A1.8 1.8 0 0 1 15 5.8V8" />
          <path d="M3 13h18M10.5 13v2h3v-2" />
        </svg>
      );
    case "tag":
      return (
        <svg {...c}>
          <path d="M12.5 3H21v8.5l-9.3 9.3a1.7 1.7 0 0 1-2.4 0l-6.1-6.1a1.7 1.7 0 0 1 0-2.4z" />
          <circle cx="17" cy="7" r="1.4" />
        </svg>
      );
    case "chat":
      return (
        <svg {...c}>
          <path d="M20.5 12a7.9 7.9 0 0 1-8.5 7.9L6 21.5l1.5-4.4A7.9 7.9 0 1 1 20.5 12z" />
        </svg>
      );
    // The bookmark, the app's mark for a project saved (Icons.bookmark_border), the same glyph the project card's bookmark draws.
    case "bookmark":
      return (
        <svg {...c}>
          <path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.2-6.5 4.2v-16a1 1 0 0 1 1-1z" />
        </svg>
      );
    case "heart":
      return (
        <svg {...c}>
          <path d="M12 20.3 4.6 13a4.7 4.7 0 0 1 6.6-6.6l.8.8.8-.8A4.7 4.7 0 0 1 19.4 13z" />
        </svg>
      );
    case "image":
      return (
        <svg {...c}>
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <circle cx="8.5" cy="9.5" r="1.6" />
          <path d="m4 17 5-5 4.5 4.5L16.5 14l3.5 3.5" />
        </svg>
      );
    case "user":
      return (
        <svg {...c}>
          <circle cx="12" cy="8" r="3.6" />
          <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
        </svg>
      );
    case "badge":
      return (
        <svg {...c}>
          <path d="M12 2.5 14.4 4l2.9-.1.8 2.8 2.4 1.7-1.1 2.7 1.1 2.7-2.4 1.7-.8 2.8-2.9-.1L12 21.5 9.6 20l-2.9.1-.8-2.8-2.4-1.7 1.1-2.7-1.1-2.7 2.4-1.7.8-2.8L9.6 4z" />
          <path d="m9 12 2.2 2.2L15.4 10" />
        </svg>
      );
    case "shield":
      return (
        <svg {...c}>
          <path d="M12 3l7 2.6v5.6c0 4.3-2.9 7.6-7 8.8-4.1-1.2-7-4.5-7-8.8V5.6z" />
          <path d="m9 12 2.2 2.2L15.4 10" />
        </svg>
      );
    case "bell":
      return (
        <svg {...c}>
          <path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5s1.5-1.5 1.5-5.5z" />
          <path d="M10.2 19a2 2 0 0 0 3.6 0" />
        </svg>
      );
    case "cog":
      return (
        <svg {...c}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 14.5a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1v.3a2 2 0 1 1-4 0v-.2a1.6 1.6 0 0 0-2.8-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3.3a2 2 0 1 1 0-4h.2a1.6 1.6 0 0 0 1.1-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3.3a2 2 0 1 1 4 0v.2a1.6 1.6 0 0 0 2.8 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7h.3a2 2 0 1 1 0 4h-.2a1.6 1.6 0 0 0-1.5 1z" />
        </svg>
      );
    case "ban":
      return (
        <svg {...c}>
          <circle cx="12" cy="12" r="9" />
          <path d="m5.6 5.6 12.8 12.8" />
        </svg>
      );
    default:
      return (
        <svg {...c}>
          <circle cx="12" cy="12" r="9" />
        </svg>
      );
  }
}
