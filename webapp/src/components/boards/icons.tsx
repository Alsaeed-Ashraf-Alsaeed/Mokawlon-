// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The boards' icons, drawn where the app draws a Material icon: the same meaning, as the site's own 24-unit strokes.
 * Decorative everywhere they appear — the words beside them carry the meaning — so each is aria-hidden.
 */
type IconProps = { size?: number; className?: string };

function Svg({ size = 18, className, children, fill = false }: IconProps & { children: React.ReactNode; fill?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke={fill ? "none" : "currentColor"}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}

/** Icons.tune_rounded — «الفلاتر», «المزيد من الفلاتر». */
export const TuneIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2.2" />
    <circle cx="9" cy="17" r="2.2" />
  </Svg>
);

/** Icons.filter_alt_outlined — «الفلترة». */
export const FilterIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 5h16l-6.2 7.6V19l-3.6-1.8v-4.6z" />
  </Svg>
);

/** Icons.swap_vert_rounded — «الترتيب». */
export const SortIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 4v15M4.5 7.5 8 4l3.5 3.5M16 20V5M12.5 16.5 16 20l3.5-3.5" />
  </Svg>
);

/** Icons.sell_outlined — «نوع العرض». */
export const TagIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3-8.7 8.7z" />
    <circle cx="8" cy="8" r="1.4" />
  </Svg>
);

/** Icons.place_outlined — «الموقع». */
export const PlaceIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" />
    <circle cx="12" cy="10" r="2.4" />
  </Svg>
);

/** Icons.category_outlined — «نوع العقار», «الصنف». */
export const CategoryIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3.5 7 11.5h10z" />
    <circle cx="17" cy="17" r="3.4" />
    <rect x="3.5" y="13.6" width="6.8" height="6.8" rx="1" />
  </Svg>
);

/** Icons.schedule_rounded — «تاريخ النشر». */
export const ScheduleIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Svg>
);

/** Icons.access_time_rounded — «حسب الوقت». */
export const TimeIcon = ScheduleIcon;

/** Icons.payments_outlined — «حسب السعر». */
export const PaymentsIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.6" />
    <path d="M6 9.5v.01M18 14.5v.01" />
  </Svg>
);

/** Icons.update_rounded — «الأحدث أولًا». */
export const NewestIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v4.5h-4.5" />
    <path d="M12 8v4l2.6 1.6" />
  </Svg>
);

/** Icons.history_rounded — «الأقدم أولًا». */
export const OldestIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" />
    <path d="M12 8v4l2.6 1.6" />
  </Svg>
);

/** Icons.trending_up_rounded — from the lowest price. */
export const UpIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m3.5 16.5 6-6 4 4 7-7M15 7.5h5.5V13" />
  </Svg>
);

/** Icons.trending_down_rounded — from the highest price. */
export const DownIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m3.5 7.5 6 6 4-4 7 7M15 16.5h5.5V11" />
  </Svg>
);

/** Icons.square_foot_rounded — «المساحة». */
export const AreaIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 4v16h16L4 4z" />
    <path d="M8 13v3h3" />
  </Svg>
);

/** Icons.bed_outlined — «عدد الغرف». */
export const BedIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 18v-9M3 14h18v4M21 14v-2.5A2.5 2.5 0 0 0 18.5 9H11v5" />
    <circle cx="7" cy="11.5" r="1.8" />
  </Svg>
);

/** Icons.bathtub_outlined — «دورات المياه». */
export const BathIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 12h17v2.5a4.5 4.5 0 0 1-4.5 4.5H8a4.5 4.5 0 0 1-4.5-4.5zM6 12V6.5A2 2 0 0 1 9.5 5M7 19l-1 1.5M17 19l1 1.5" />
  </Svg>
);

/** Icons.checklist_rounded — «مواصفات {النوع}». */
export const ChecklistIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m3.5 7 1.8 1.8L8.5 5.5M3.5 15l1.8 1.8 3.2-3.3M12 7.5h8.5M12 15.5h8.5" />
  </Svg>
);

/** Icons.layers_outlined — «عدد الأدوار». */
export const LayersIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z" />
    <path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5" />
  </Svg>
);

/** Icons.verified_outlined — «الحالة». */
export const ConditionIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3.2 14.3 5l2.9-.1.9 2.8 2.3 1.7-.9 2.7.9 2.7-2.3 1.7-.9 2.8-2.9-.1L12 20.8 9.7 19l-2.9.1-.9-2.8-2.3-1.7.9-2.7-.9-2.7 2.3-1.7.9-2.8 2.9.1z" />
    <path d="m9 12 2 2 4-4" />
  </Svg>
);

/** Icons.inventory_2_outlined — the quantity. */
export const BoxIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 8h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM3 4.5h18V8H3zM10 12h4" />
  </Svg>
);

/** Icons.local_offer_outlined — the brand. */
export const BrandIcon = TagIcon;

/** Icons.local_shipping_outlined — delivery. */
export const TruckIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 6.5h11v9h-11zM13.5 9.5h4l3 3v3h-7z" />
    <circle cx="6.5" cy="17.5" r="1.8" />
    <circle cx="16.5" cy="17.5" r="1.8" />
  </Svg>
);

/** Icons.public — the row that takes every place. */
export const GlobeIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c2.4 2.6 3.5 5.4 3.5 8.5s-1.1 5.9-3.5 8.5c-2.4-2.6-3.5-5.4-3.5-8.5S9.6 6.1 12 3.5z" />
  </Svg>
);

/** Icons.check — a row chosen. */
export const CheckIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Svg>
);

/** Icons.close_rounded. */
export const CloseIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
  </Svg>
);

/** Icons.search. */
export const SearchIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.6-3.6" />
  </Svg>
);

/** A chevron pointing down — a field that opens a choice. */
export const ChevronDown = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);

/** Icons.chevron_left — a row that opens another list (in RTL, onward is to the left). */
export const ChevronOnward = (p: IconProps) => (
  <Svg {...p}>
    <path d="m14.5 6-6 6 6 6" />
  </Svg>
);

/** Icons.arrow_forward — back, in a right-to-left drill-down. */
export const BackArrow = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 12h15M13.5 6l6 6-6 6" />
  </Svg>
);

/** Icons.filter_alt_off_outlined — «مسح الفلاتر». */
export const FilterOffIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 5h11M19.5 5H20l-6.2 7.6V19l-3.6-1.8v-4.6L6.6 8.2M3 3l18 18" />
  </Svg>
);

/** Icons.view_list_rounded — «القائمة». */
export const ListIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 6.5h11M9 12h11M9 17.5h11" />
    <circle cx="4.8" cy="6.5" r="1.1" />
    <circle cx="4.8" cy="12" r="1.1" />
    <circle cx="4.8" cy="17.5" r="1.1" />
  </Svg>
);

/** Icons.map_rounded — «خريطة». */
export const MapIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5z" />
    <path d="M9 4v13M15 6.5v13" />
  </Svg>
);

/** Icons.center_focus_strong_rounded — «إظهار كل الإعلانات». */
export const FitIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
);

/** Icons.zoom_in_map_rounded — «تكبير». */
export const ZoomInIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.6-3.6M11 8v6M8 11h6" />
  </Svg>
);

/** Icons.add_home_work_outlined — «أضف عقارك». */
export const AddHomeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 11 12 4l8.5 7M5.5 9.5V20h7M17 14v6M14 17h6" />
  </Svg>
);
