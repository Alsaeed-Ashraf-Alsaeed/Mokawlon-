// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';

/// An icon for each entry of [jobs].
///
/// The services surface used to render 44 identical dark tiles that differed
/// only by their Arabic label, so finding a trade meant reading every tile.
/// A glyph gives each one a shape the eye can pick out while scrolling.
///
/// Keys are matched on the trimmed label because the list in `data.dart` has at
/// least one entry with a leading space (' نقل عفش'); looking up the raw string
/// would silently fall through to the default for it.
IconData serviceIcon(String job) =>
    _icons[job.trim()] ?? Icons.handyman_outlined;

/// Every label the table holds: [jobs], and the trades retired from it (`kRetiredTrades`), whose holders still show their icon.
/// The reference seed reads this table for the server's trades (backend/db/seeds/project-catalogue.mjs).
Iterable<String> get serviceIconLabels => _icons.keys;

const Map<String, IconData> _icons = <String, IconData>{
  'مقاول عام': Icons.engineering_outlined,
  'مقاول بنية تحتية': Icons.foundation_outlined,
  'مصنعي': Icons.precision_manufacturing_outlined,
  'عظم بالمواد': Icons.domain_outlined,
  'تسليم مفتاح': Icons.vpn_key_outlined,
  'تشطيب': Icons.format_paint_outlined,
  'نجار مسلح': Icons.carpenter_outlined,
  'حداد مسلح': Icons.construction_outlined,
  'بناء': Icons.apartment_outlined,
  'كهربائي': Icons.electrical_services_outlined,
  'سباك': Icons.plumbing_outlined,
  'مبلط': Icons.grid_on_outlined,
  'مليس': Icons.texture_outlined,
  'معلم جبس': Icons.roofing_outlined,
  'دهان': Icons.brush_outlined,
  'معلم حجر و رخام': Icons.dashboard_customize_outlined,
  'عامل': Icons.person_outline,
  'مورد مواد بناء': Icons.local_shipping_outlined,
  'تمديد غاز': Icons.local_fire_department_outlined,
  'تصنيع و توريد': Icons.factory_outlined,
  'مصاعد': Icons.elevator_outlined,
  'فني تكييف': Icons.ac_unit_outlined,
  'مكاتب هندسية': Icons.architecture_outlined,
  'إشراف هندسي': Icons.fact_check_outlined,
  'إشراف ومتابعة': Icons.visibility_outlined,
  'تصميم': Icons.design_services_outlined,
  'صيانة و تشغيل': Icons.build_outlined,
  'صيانة و نظافة': Icons.cleaning_services_outlined,
  'تأجير معدّات ثقيلة': Icons.agriculture_outlined,
  'سائق معدة': Icons.drive_eta_outlined,
  'ميكانيكي': Icons.car_repair,
  'ورشة تبريد': Icons.kitchen_outlined,
  'نجار موبليا': Icons.chair_outlined,
  'نجار باب و شباك': Icons.door_front_door_outlined,
  'نقل عفش': Icons.moving_outlined,
  'لحام': Icons.hardware_outlined,
  'مهندس موقع': Icons.engineering_outlined,
  'مهندس تصميم': Icons.draw_outlined,
  'مهندس مكتب فني': Icons.description_outlined,
  'مهندس إستشاري': Icons.support_agent_outlined,
  'حدادة': Icons.handyman_outlined,
  'ألمينيوم': Icons.window_outlined,
  'بويجي': Icons.imagesearch_roller_outlined,
  'عزل مائي و حراري': Icons.water_damage_outlined,
  'عزل خزانات': Icons.opacity_outlined,
  'كشف تسربات المياه': Icons.water_drop_outlined,
  'تسليك مجاري': Icons.plumbing_outlined,
  'مكافحة حشرات': Icons.pest_control_outlined,
  'ترميمات عامة': Icons.home_repair_service_outlined,
  'هدم و إزالة': Icons.domain_disabled_outlined,
  'حفر و أساسات': Icons.foundation_outlined,
  'صب خرسانة و مضخات': Icons.commute_outlined,
  'توريد خرسانة جاهزة': Icons.local_shipping_outlined,
  'أسفلت و رصف': Icons.add_road_outlined,
  'إيبوكسي و أرضيات': Icons.layers_outlined,
  'باركيه و أرضيات خشبية': Icons.grid_view_outlined,
  'ورق جدران': Icons.wallpaper_outlined,
  'ديكورات جبس بورد': Icons.roofing_outlined,
  'مصمم ديكور داخلي': Icons.chair_alt_outlined,
  'أعمال زجاج و سيكوريت': Icons.window_outlined,
  'كلادينج و واجهات': Icons.view_quilt_outlined,
  'مظلات و سواتر': Icons.deck_outlined,
  'هناجر و مستودعات': Icons.warehouse_outlined,
  'ساندوتش بانل': Icons.view_agenda_outlined,
  'بيوت شعر و خيام': Icons.cabin_outlined,
  'تنسيق حدائق و عشب صناعي': Icons.grass_outlined,
  'شبكات ري': Icons.water_outlined,
  'مسابح و نوافير': Icons.pool_outlined,
  'مطابخ': Icons.countertops_outlined,
  'خزائن و غرف ملابس': Icons.shelves,
  'أبواب أوتوماتيكية و رول': Icons.garage_outlined,
  'حديد مشغول و ستانلس': Icons.fence_outlined,
  'كاميرات مراقبة و أنظمة أمنية': Icons.videocam_outlined,
  'أنظمة إنذار و إطفاء حريق': Icons.fire_extinguisher,
  'طاقة شمسية': Icons.solar_power_outlined,
  'أعمال مساحة': Icons.straighten_outlined,
  'فحص تربة و مختبرات': Icons.science_outlined,
  'سقالات و شدات معدنية': Icons.line_weight,
  'نقل مخلفات بناء': Icons.delete_sweep_outlined,
  'ملاعب رياضية': Icons.sports_soccer_outlined,
  'حفر آبار': Icons.opacity_outlined,
  'أعمال بحرية': Icons.sailing_outlined,
  // The home services a customer asks for by name (owner, 20 Nov 2026: «every single service should be there»), from the
  // services Saudi home-maintenance apps list. Appended, as every trade is: accounts and projects store the label.
  'صيانة أجهزة منزلية': Icons.kitchen_outlined,
  'سخانات مياه': Icons.hot_tub_outlined,
  'تكييف مركزي': Icons.air_outlined,
  'ستلايت و شاشات': Icons.tv_outlined,
  'شبكات و إنترنت': Icons.router_outlined,
  'انتركم و منزل ذكي': Icons.settings_remote_outlined,
  'ستائر': Icons.curtains_outlined,
  'فك و تركيب أثاث': Icons.chair_outlined,
  'تنظيف خزانات': Icons.water_drop_outlined,
  'تنظيف كنب و سجاد': Icons.weekend_outlined,
  'مولدات كهرباء': Icons.bolt_outlined,
  'مضخات مياه': Icons.water_outlined,
  'أقفال و مفاتيح': Icons.key_outlined,
  'جلي و تلميع رخام': Icons.auto_awesome_outlined,
  'أخرى': Icons.more_horiz,
};
