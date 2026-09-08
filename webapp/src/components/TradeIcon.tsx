// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A glyph per trade.
 *
 * The app maps each trade to a Material icon so a wall of tiles differing only
 * by their Arabic label becomes scannable — the comment in `service_icons.dart`
 * says the services screen "used to render 44 identical dark tiles". The same
 * problem exists here, so the same fix: a small set of hand-drawn shapes keyed
 * off the app's icon names, grouped so related trades share a family.
 */
const PATHS: Record<string, string> = {
  engineering_outlined: "M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6",
  foundation_outlined: "M3 20h18M5 20v-6h14v6M7 14V9h10v5M12 9V4",
  domain_outlined: "M3 21h18M6 21V6h6v15M12 11h6v10M8 9h2M8 13h2M15 14h1M15 17h1",
  vpn_key_outlined: "M14 8a4 4 0 1 0-3.5 4L12 14l2 2 2-2 2 2 2-2-4-4a4 4 0 0 0-.5-2z",
  format_paint_outlined: "M5 4h11v6H5zM10 10v4M8 14h4v6H8z",
  carpenter_outlined: "M4 20l8-8M12 12l6-6-3-3-6 6M9 9l3 3",
  construction_outlined: "M3 21h18M6 21V10l6-4 6 4v11M9 21v-5h6v5",
  apartment_outlined: "M4 21V7h7v14M11 21V3h9v18M7 11h1M7 15h1M14 7h1M14 11h1M14 15h1",
  electrical_services_outlined: "M13 3l-7 9h5l-1 9 7-9h-5z",
  plumbing_outlined: "M7 4v6a5 5 0 0 0 5 5h5M17 11l3 4-3 4M4 4h6",
  grid_on_outlined: "M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18",
  texture_outlined: "M4 12h16M4 8h16M4 16h16M4 20h16M4 4h16",
  roofing_outlined: "M3 12l9-8 9 8M6 11v9h12v-9M10 20v-5h4v5",
  brush_outlined: "M9 15l6-9 4 3-6 9zM7 17c0 2-1 3-3 3 1-1 1-2 1-3s1-2 2-2 2 1 2 2",
  local_shipping_outlined: "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  ac_unit_outlined: "M12 3v18M4 7l16 10M20 7L4 17M12 7l-2-2M12 7l2-2M12 17l-2 2M12 17l2 2",
  architecture_outlined: "M12 3L4 20h16zM12 3v17M8 14h8",
  design_services_outlined: "M4 20l5-1 9-9-4-4-9 9zM14 6l4 4M4 20l1-5",
  build_outlined: "M14 6a4 4 0 0 1 5 5l-8 8-3 3-3-3 3-3 8-8a4 4 0 0 1-2-2z",
  cleaning_services_outlined: "M9 3h6v6H9zM7 9h10l-1 5H8zM9 14v7M12 14v7M15 14v7",
  elevator_outlined: "M5 3h14v18H5zM12 3v18M8 8l1-2 1 2M14 16l1 2 1-2",
  precision_manufacturing_outlined: "M4 20h16M6 20v-5l5-3M11 12l3-6 4 2-3 6M9 9l3 1",
  factory_outlined: "M3 21h18V10l-5 3V10l-5 3V6H3z M7 21v-4M12 21v-4M17 21v-4",
  local_fire_department_outlined: "M12 3c2 4 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3 1-6 1-8z",
  agriculture_outlined: "M3 17a3 3 0 1 0 6 0 3 3 0 0 0-6 0M15 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0M6 14V8h5l2 4h4v4",
  drive_eta_outlined: "M5 16h14M6 16l1-6h10l1 6M7 19a1 1 0 1 0 0-2 1 1 0 0 0 0 2M17 19a1 1 0 1 0 0-2 1 1 0 0 0 0 2",
  car_repair: "M5 16h14M6 16l1-6h10l1 6M8 19v1M16 19v1M12 4l1 3h-2z",
  person_outline: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0",
  fact_check_outlined: "M4 4h16v16H4zM8 9h5M8 13h5M16 9l1 1 2-2",
  visibility_outlined: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  dashboard_customize_outlined: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
};

const FALLBACK = "M4 20h16M6 20V9l6-4 6 4v11M10 20v-6h4v6";

export function TradeIcon({ icon, size = 22 }: { icon: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d={PATHS[icon] ?? FALLBACK} />
    </svg>
  );
}
