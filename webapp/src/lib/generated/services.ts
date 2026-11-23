/**
 * The trades, GENERATED from `mobile-app/lib/ui/widgets/service_icons.dart`.
 *
 * That file is the canonical list because it is the one that must stay in step
 * with the icons; `data.dart`'s `jobs` carries the same labels plus free text.
 *
 * Labels are stored **trimmed**. The Dart looks its icons up on the trimmed
 * label precisely because `data.dart` has at least one entry with a leading
 * space (' نقل عفش'), and matching the raw string silently falls through to the
 * default. Contractor documents in production hold 1,234 distinct service
 * strings, most of them free text, so a lookup here must tolerate a miss.
 *
 * `icon` is the Material Symbols name the app uses, kept so the two front ends
 * can show the same glyph for the same trade.
 */

export interface Trade {
  label: string;
  icon: string;
}

export const TRADES: Trade[] = [
  {
    "label": "مقاول عام",
    "icon": "engineering_outlined"
  },
  {
    "label": "مقاول بنية تحتية",
    "icon": "foundation_outlined"
  },
  {
    "label": "مصنعي",
    "icon": "precision_manufacturing_outlined"
  },
  {
    "label": "عظم بالمواد",
    "icon": "domain_outlined"
  },
  {
    "label": "تسليم مفتاح",
    "icon": "vpn_key_outlined"
  },
  {
    "label": "تشطيب",
    "icon": "format_paint_outlined"
  },
  {
    "label": "نجار مسلح",
    "icon": "carpenter_outlined"
  },
  {
    "label": "حداد مسلح",
    "icon": "construction_outlined"
  },
  {
    "label": "بناء",
    "icon": "apartment_outlined"
  },
  {
    "label": "كهربائي",
    "icon": "electrical_services_outlined"
  },
  {
    "label": "سباك",
    "icon": "plumbing_outlined"
  },
  {
    "label": "مبلط",
    "icon": "grid_on_outlined"
  },
  {
    "label": "مليس",
    "icon": "texture_outlined"
  },
  {
    "label": "معلم جبس",
    "icon": "roofing_outlined"
  },
  {
    "label": "دهان",
    "icon": "brush_outlined"
  },
  {
    "label": "معلم حجر و رخام",
    "icon": "dashboard_customize_outlined"
  },
  {
    "label": "عامل",
    "icon": "person_outline"
  },
  {
    "label": "مورد مواد بناء",
    "icon": "local_shipping_outlined"
  },
  {
    "label": "تمديد غاز",
    "icon": "local_fire_department_outlined"
  },
  {
    "label": "تصنيع و توريد",
    "icon": "factory_outlined"
  },
  {
    "label": "مصاعد",
    "icon": "elevator_outlined"
  },
  {
    "label": "فني تكييف",
    "icon": "ac_unit_outlined"
  },
  {
    "label": "مكاتب هندسية",
    "icon": "architecture_outlined"
  },
  {
    "label": "إشراف هندسي",
    "icon": "fact_check_outlined"
  },
  {
    "label": "إشراف ومتابعة",
    "icon": "visibility_outlined"
  },
  {
    "label": "تصميم",
    "icon": "design_services_outlined"
  },
  {
    "label": "صيانة و تشغيل",
    "icon": "build_outlined"
  },
  {
    "label": "صيانة و نظافة",
    "icon": "cleaning_services_outlined"
  },
  {
    "label": "تأجير معدّات ثقيلة",
    "icon": "agriculture_outlined"
  },
  {
    "label": "سائق معدة",
    "icon": "drive_eta_outlined"
  },
  {
    "label": "ميكانيكي",
    "icon": "car_repair"
  },
  {
    "label": "ورشة تبريد",
    "icon": "kitchen_outlined"
  },
  {
    "label": "نجار موبليا",
    "icon": "chair_outlined"
  },
  {
    "label": "نجار باب و شباك",
    "icon": "door_front_door_outlined"
  },
  {
    "label": "نقل عفش",
    "icon": "moving_outlined"
  },
  {
    "label": "لحام",
    "icon": "hardware_outlined"
  },
  {
    "label": "مهندس موقع",
    "icon": "engineering_outlined"
  },
  {
    "label": "مهندس تصميم",
    "icon": "draw_outlined"
  },
  {
    "label": "مهندس مكتب فني",
    "icon": "description_outlined"
  },
  {
    "label": "مهندس إستشاري",
    "icon": "support_agent_outlined"
  },
  {
    "label": "حدادة",
    "icon": "handyman_outlined"
  },
  {
    "label": "ألمينيوم",
    "icon": "window_outlined"
  },
  {
    "label": "بويجي",
    "icon": "imagesearch_roller_outlined"
  },
  {
    "label": "عزل مائي و حراري",
    "icon": "water_damage_outlined"
  },
  {
    "label": "عزل خزانات",
    "icon": "opacity_outlined"
  },
  {
    "label": "كشف تسربات المياه",
    "icon": "water_drop_outlined"
  },
  {
    "label": "تسليك مجاري",
    "icon": "plumbing_outlined"
  },
  {
    "label": "مكافحة حشرات",
    "icon": "pest_control_outlined"
  },
  {
    "label": "ترميمات عامة",
    "icon": "home_repair_service_outlined"
  },
  {
    "label": "هدم و إزالة",
    "icon": "domain_disabled_outlined"
  },
  {
    "label": "حفر و أساسات",
    "icon": "foundation_outlined"
  },
  {
    "label": "صب خرسانة و مضخات",
    "icon": "commute_outlined"
  },
  {
    "label": "توريد خرسانة جاهزة",
    "icon": "local_shipping_outlined"
  },
  {
    "label": "أسفلت و رصف",
    "icon": "add_road_outlined"
  },
  {
    "label": "إيبوكسي و أرضيات",
    "icon": "layers_outlined"
  },
  {
    "label": "باركيه و أرضيات خشبية",
    "icon": "grid_view_outlined"
  },
  {
    "label": "ورق جدران",
    "icon": "wallpaper_outlined"
  },
  {
    "label": "ديكورات جبس بورد",
    "icon": "roofing_outlined"
  },
  {
    "label": "مصمم ديكور داخلي",
    "icon": "chair_alt_outlined"
  },
  {
    "label": "أعمال زجاج و سيكوريت",
    "icon": "window_outlined"
  },
  {
    "label": "كلادينج و واجهات",
    "icon": "view_quilt_outlined"
  },
  {
    "label": "مظلات و سواتر",
    "icon": "deck_outlined"
  },
  {
    "label": "هناجر و مستودعات",
    "icon": "warehouse_outlined"
  },
  {
    "label": "ساندوتش بانل",
    "icon": "view_agenda_outlined"
  },
  {
    "label": "بيوت شعر و خيام",
    "icon": "cabin_outlined"
  },
  {
    "label": "تنسيق حدائق و عشب صناعي",
    "icon": "grass_outlined"
  },
  {
    "label": "شبكات ري",
    "icon": "water_outlined"
  },
  {
    "label": "مسابح و نوافير",
    "icon": "pool_outlined"
  },
  {
    "label": "مطابخ",
    "icon": "countertops_outlined"
  },
  {
    "label": "خزائن و غرف ملابس",
    "icon": "shelves"
  },
  {
    "label": "أبواب أوتوماتيكية و رول",
    "icon": "garage_outlined"
  },
  {
    "label": "حديد مشغول و ستانلس",
    "icon": "fence_outlined"
  },
  {
    "label": "كاميرات مراقبة و أنظمة أمنية",
    "icon": "videocam_outlined"
  },
  {
    "label": "أنظمة إنذار و إطفاء حريق",
    "icon": "fire_extinguisher"
  },
  {
    "label": "طاقة شمسية",
    "icon": "solar_power_outlined"
  },
  {
    "label": "أعمال مساحة",
    "icon": "straighten_outlined"
  },
  {
    "label": "فحص تربة و مختبرات",
    "icon": "science_outlined"
  },
  {
    "label": "سقالات و شدات معدنية",
    "icon": "line_weight"
  },
  {
    "label": "نقل مخلفات بناء",
    "icon": "delete_sweep_outlined"
  },
  {
    "label": "ملاعب رياضية",
    "icon": "sports_soccer_outlined"
  },
  {
    "label": "حفر آبار",
    "icon": "opacity_outlined"
  },
  {
    "label": "أعمال بحرية",
    "icon": "sailing_outlined"
  },
  {
    "label": "صيانة أجهزة منزلية",
    "icon": "kitchen_outlined"
  },
  {
    "label": "سخانات مياه",
    "icon": "hot_tub_outlined"
  },
  {
    "label": "تكييف مركزي",
    "icon": "air_outlined"
  },
  {
    "label": "ستلايت و شاشات",
    "icon": "tv_outlined"
  },
  {
    "label": "شبكات و إنترنت",
    "icon": "router_outlined"
  },
  {
    "label": "انتركم و منزل ذكي",
    "icon": "settings_remote_outlined"
  },
  {
    "label": "ستائر",
    "icon": "curtains_outlined"
  },
  {
    "label": "فك و تركيب أثاث",
    "icon": "chair_outlined"
  },
  {
    "label": "تنظيف خزانات",
    "icon": "water_drop_outlined"
  },
  {
    "label": "تنظيف كنب و سجاد",
    "icon": "weekend_outlined"
  },
  {
    "label": "مولدات كهرباء",
    "icon": "bolt_outlined"
  },
  {
    "label": "مضخات مياه",
    "icon": "water_outlined"
  },
  {
    "label": "أقفال و مفاتيح",
    "icon": "key_outlined"
  },
  {
    "label": "جلي و تلميع رخام",
    "icon": "auto_awesome_outlined"
  },
  {
    "label": "أخرى",
    "icon": "more_horiz"
  }
];

/** Trades ordered by how many contractors actually list them, measured against
 *  production. Used to decide what earns a place on the home page. */
export const TOP_TRADES: string[] = [
  "مقاول عام",
  "تشطيب",
  "عظم بالمواد",
  "تسليم مفتاح",
  "كهربائي",
  "مبلط",
  "دهان",
  "سباك",
  "بناء",
  "مصنعي",
  "مليس",
  "نجار مسلح"
];
