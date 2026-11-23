// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A glyph per trade.
 *
 * The app maps each trade to a Material icon so a wall of tiles differing only
 * by their Arabic label becomes scannable — the comment in `service_icons.dart`
 * says the services screen "used to render 44 identical dark tiles". The same
 * problem exists here, so the same fix: a small set of hand-drawn shapes keyed
 * off the app's icon names, grouped so related trades share a family. Every icon name in the trades list has a drawing
 * (tradeIcons.test.ts); the house below is for a name the list does not have.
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
  // The rest of the app's trades (service_icons.dart, generated/services.ts): each name that had no drawing fell back to the house, so
  // a wall of tiles differing only by their label was back. Drawn in the same outlined look, every one of them.
  kitchen_outlined: "M6 3h12v18H6zM6 10h12M9 6v1.5M9 13v3",
  chair_outlined: "M8 3v10h9M8 7h6M8 13v8M17 13v8",
  door_front_door_outlined: "M6 21V3h12v18M4 21h16M14 12h1",
  moving_outlined: "M4 5h10v14H4zM14 12h6M17 9l3 3-3 3",
  hardware_outlined: "M10 6l4-3 6 6-3 4-7-7zM13 11L4 20",
  draw_outlined: "M5 19l1-4L17 4l3 3L9 18zM15 6l3 3M4 21h16",
  description_outlined: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  support_agent_outlined: "M5 14v-2a7 7 0 0 1 14 0v2M4 14h2v4H4zM18 14h2v4h-2zM18 18c0 2-3 3-6 3",
  handyman_outlined: "M3 8h15c0 3-2 4-5 4v3h3v3H8v-3h3v-3C8 12 5 11 3 8z",
  window_outlined: "M4 4h16v16H4zM12 4v16M4 12h16",
  imagesearch_roller_outlined: "M5 3h12v5H5zM17 5h3v6h-9v3M9.5 14h3v7h-3z",
  water_damage_outlined: "M3 11l9-8 9 8M5 10v10h14V10M12 12c-2 2.5-3 3.8-3 5a3 3 0 0 0 6 0c0-1.2-1-2.5-3-5z",
  opacity_outlined: "M12 3c-4 4.5-6.5 7.5-6.5 11a6.5 6.5 0 0 0 13 0C18.5 10.5 16 7.5 12 3zM5.5 14h13",
  water_drop_outlined: "M12 3c-4 5-6 8-6 11a6 6 0 0 0 12 0c0-3-2-6-6-11zM9 15a3 3 0 0 0 3 3",
  pest_control_outlined: "M12 7c3 0 5 2.5 5 6s-2 6-5 6-5-2.5-5-6 2-6 5-6zM12 7v12M8 5l2 2M16 5l-2 2M7 12H4M17 12h3M7.5 16L5 18M16.5 16l2.5 2",
  home_repair_service_outlined: "M4 9h16v10H4zM9 9V6h6v3M4 14h16M11 13h2v2h-2z",
  domain_disabled_outlined: "M3 21h18M6 21V8l6-4 6 4v13M9 11h1M9 15h1M14 11h1M14 15h1M3 3l18 18",
  commute_outlined: "M3 14V9l7-4 5 3v6H3zM15 11h3l3 3v3h-2M15 17h-2M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  add_road_outlined: "M7 3L3 21M17 3l4 18M12 4v3M12 10v4M12 17v3",
  layers_outlined: "M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5",
  grid_view_outlined: "M3 3h18v18H3zM3 9h18M3 15h18M9 3v6M15 9v6M9 15v6",
  wallpaper_outlined: "M4 4h16v16H4zM9 4v16M15 4v16M12 9l1.5 3-1.5 3-1.5-3z",
  chair_alt_outlined: "M7 10V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v4M5 10a2 2 0 0 1 2 2v2h10v-2a2 2 0 0 1 4 0v5H3v-5a2 2 0 0 1 2-2zM6 17v3M18 17v3",
  view_quilt_outlined: "M4 4h16v16H4zM4 12h8M12 4v16M12 10h8",
  deck_outlined: "M4 9l2-5h12l2 5zM4 9h16M6 9v11M18 9v11",
  warehouse_outlined: "M3 21V11C3 7 7 4 12 4s9 3 9 7v10M7 21v-8h10v8M7 17h10",
  view_agenda_outlined: "M3 5h18v14H3zM3 9h18M3 15h18M7 9v6M12 9v6M17 9v6",
  cabin_outlined: "M12 4L3 20h18zM12 12l-3.5 8M12 12l3.5 8M2 20h20",
  grass_outlined: "M12 21V9M12 13c-4 0-6-3-6-7 4 0 6 3 6 7M12 10c3 0 6-2 6-6-3 0-6 2-6 6M5 21h14",
  water_outlined: "M3 7c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0",
  pool_outlined: "M8 14V5M16 14V5M8 8.5h8M8 11.5h8M3 18c2-1.5 3.5-1.5 6 0s4 1.5 6 0 4-1.5 6 0",
  countertops_outlined: "M3 8h18v3H3zM5 11v9h14v-9M12 11v9M10 15v1.5M14 15v1.5",
  shelves: "M4 3h16v17H4zM12 3v17M9.5 10v3M14.5 10v3M6 20v1.5M18 20v1.5",
  garage_outlined: "M3 21V9l9-6 9 6v12M6 21v-9h12v9M6 15h12M6 18h12",
  fence_outlined: "M5 21V8l1.5-3L8 8v13M11 21V8l1.5-3L14 8v13M17 21V8l1.5-3L20 8v13M3 12h18M3 17h18",
  videocam_outlined: "M3 7h12v10H3zM15 11l6-4v10l-6-4z",
  fire_extinguisher: "M8 10a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v11H8zM12 8V4h5M17 4l3 2M8 14h8",
  solar_power_outlined: "M6 12h12l3 8H3zM4.5 16h15M10 12l-1 8M14 12l1 8M12 3v2.5M5.5 5.5L7 7M18.5 5.5L17 7",
  straighten_outlined: "M3 8h18v8H3zM7 8v3M11 8v4M15 8v3",
  science_outlined: "M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3M7.5 15h9",
  line_weight: "M5 3v18M19 3v18M5 9h14M5 15h14M5 9l14 6M5 15l14 6",
  delete_sweep_outlined: "M5 7h14M10 7V4h4v3M6 7l1 14h10l1-14M10 11v6M14 11v6",
  sports_soccer_outlined: "M3 5h18v14H3zM12 5v14M3 9h3v6H3M21 9h-3v6h3M10 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0",
  sailing_outlined: "M12 3v13M12 3l7 12h-7M12 7l-5 8h5M4 18h16l-3 3H7z",
  hot_tub_outlined: "M7 5c0-1.1 2.2-2 5-2s5 .9 5 2v14c0 1.1-2.2 2-5 2s-5-.9-5-2zM7 5c0 1.1 2.2 2 5 2s5-.9 5-2M12 11c-1.5 1.8-2 2.6-2 3.5a2 2 0 0 0 4 0c0-.9-.5-1.7-2-3.5z",
  air_outlined: "M3 8h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 18h8",
  tv_outlined: "M3 7h18v11H3zM8 21h8M12 18v3M9 3l3 4 3-4",
  router_outlined: "M4 15h16v5H4zM7.5 17.5h1M11.5 17.5h1M12 12h.01M9 9.5a4 4 0 0 1 6 0M6.5 7a7.5 7.5 0 0 1 11 0",
  settings_remote_outlined: "M9 4h6a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM12 8h.01M10.5 12h3M10.5 15.5h3M5 9a5 5 0 0 0 0 6M19 9a5 5 0 0 1 0 6",
  curtains_outlined: "M3 4h18M5 4c0 7 0 12-1 16h6c-2-4-3-10-3-16M19 4c0 7 0 12 1 16h-6c2-4 3-10 3-16",
  weekend_outlined: "M4 11V8a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v3M2 13a2 2 0 0 1 4 0v1h12v-1a2 2 0 0 1 4 0v5H2zM5 18v2M19 18v2",
  bolt_outlined: "M7 8V5h10v3M3 8h18v10H3zM13 10.5l-3 3h4l-1.5 3M5 18v2M19 18v2",
  key_outlined: "M20 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0M11.5 11.5L4 19v2h3v-2h2v-2h2l1-1",
  auto_awesome_outlined: "M10 5L12.1 9.9L17 12L12.1 14.1L10 19L7.9 14.1L3 12L7.9 9.9zM18.5 2.5L19.4 4.6L21.5 5.5L19.4 6.4L18.5 8.5L17.6 6.4L15.5 5.5L17.6 4.6zM18.5 15.5L19.4 17.6L21.5 18.5L19.4 19.4L18.5 21.5L17.6 19.4L15.5 18.5L17.6 17.6z",
  more_horiz: "M3.6 12a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 0 0-2.8 0M10.6 12a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 0 0-2.8 0M17.6 12a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 0 0-2.8 0",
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
